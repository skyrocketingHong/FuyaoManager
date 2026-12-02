package server

import (
	"context"
	"errors"
	"path/filepath"
	"time"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddyinventory"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/publicationmedia"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/staticpackage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func (a *API) runCaddyTakeover(ctx context.Context) {
	if len(a.cfg.CaddyReadCmd) > 0 {
		// Newly discovered sites follow the existing inventory ownership rule.
		if admin, err := a.store.CaddyInventoryOwner(ctx); err == nil && admin != nil {
			entries, err := caddyinventory.Read(ctx, a.cfg.CaddyReadCmd)
			if err == nil {
				_, err = a.store.SyncCaddySites(ctx, *admin, entries)
			}
			if err != nil && ctx.Err() == nil {
				a.logger.Warn("Caddy inventory could not be synchronized; retry from Websites")
			}
		}
	}
	for ctx.Err() == nil {
		work, err := a.caddyTakeoverStep(ctx)
		if err != nil && ctx.Err() == nil {
			a.logger.Error("process Caddy site takeover", "error", err)
		}
		if work && err == nil {
			continue
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(5 * time.Second):
		}
	}
}

// The leader lock survives through each site's durable receipt. Lifecycle and
// publication transactions independently recheck its real administrator/owner.
func (a *API) caddyTakeoverStep(ctx context.Context) (bool, error) {
	return a.store.ProcessNextCaddyTakeover(ctx, func(id uuid.UUID, owner, build, live *uuid.UUID) string {
		reason := ""
		switch {
		case owner == nil:
			reason = "owner_required"
		case live != nil:
			c, err := a.store.GetCaddySite(ctx, id, *owner)
			management, readErr := a.store.GetCaddyManagement(ctx, id)
			release, releaseErr := a.store.Releases.GetCurrentForUser(ctx, id, *owner)
			if err != nil || readErr != nil || releaseErr != nil || management == nil {
				reason = "source_config_changed"
			} else {
				active, err := a.cfg.CaddyControl(ctx, caddymanage.Request{Operation: "inspect", SiteKey: c.SourceKey})
				if err != nil || !active.Adopted || active.Drifted || active.RuntimeUncertain || active.RootRevisionID != management.RootRevisionID || active.PublishedReleaseID != release.ReleaseDir {
					reason = "source_config_changed"
				}
			}
		default:
			reason = a.takeoverCaddySite(ctx, id, *owner, build)
		}
		return reason
	})
}

func (a *API) takeoverCaddySite(ctx context.Context, id, actor uuid.UUID, buildID *uuid.UUID) string {
	c, err := a.store.GetCaddySite(ctx, id, actor)
	if err != nil || !c.Present {
		return "source_missing"
	}
	if caddyProtected(c) && !caddyPublicPage(c) {
		return "protected_control_plane"
	}
	if c.Kind == "unsupported" {
		return "site_kind_unsupported"
	}
	m, err := a.store.GetCaddyManagement(ctx, id)
	if err != nil {
		return "caddy_unavailable"
	}
	if m == nil {
		observed, inspectErr := a.cfg.CaddyControl(ctx, caddymanage.Request{Operation: "inspect", SiteKey: c.SourceKey})
		switch {
		case inspectErr == nil && observed.Registered && (caddyStatic(c) || caddyPublicPage(c)):
			_, err = a.store.MutateCaddyManagement(ctx, actor, id, store.CaddyETag(id, nil), "autoAdoptCaddySite", func(site store.CaddySite, current *store.CaddyManagement) (*store.CaddyManagement, string, error) {
				return a.adoptRegistered(ctx, site, current)
			})
		case caddyPublicPage(c):
			return "operator_registration_required"
		case inspectErr != nil && !errors.Is(inspectErr, caddymanage.ErrNotRegistered) && !errors.Is(inspectErr, caddymanage.ErrUnsupported):
			return caddyErrorCode(inspectErr)
		default:
			candidate, err := a.cfg.CaddyControl(ctx, caddymanage.Request{Operation: "entrance-candidate", SiteKey: c.SourceKey, SiteID: id.String()})
			if err != nil {
				return caddyErrorCode(err)
			}
			if !candidate.Registered || candidate.Settings.Entrance == nil {
				return "site_kind_unsupported"
			}
			if err = a.adoptEntrance(ctx, actor, id, c.Kind, "\"entrance-"+id.String()+"-"+candidate.SourceDigest+"\""); err != nil {
				return caddyErrorCode(err)
			}
		}
		if err != nil {
			return caddyErrorCode(err)
		}
	}
	if c.Kind != "static" {
		return ""
	}
	site, err := a.store.Sites.GetForUser(ctx, id, actor)
	if err != nil {
		return "owner_required"
	}
	if a.provisioner != nil {
		host, err := a.previewHost(ctx, id, actor)
		if err != nil || a.provisioner.Provision(site.Site, site.Settings, "https://"+host) != nil {
			return "provision_failed"
		}
	}
	// Refresh after entrance acquisition, which retains site ID but changes source key.
	c, err = a.store.GetCaddySite(ctx, id, actor)
	if err != nil {
		return "source_missing"
	}
	if caddymanage.ManagedSiteKind(c.SourceKey) != "" && c.Kind == "static" {
		if !c.AcquiredEntrance {
			return ""
		} // A newly created platform entrance has no original site.
	}
	m, err = a.store.GetCaddyManagement(ctx, id)
	if err != nil || m == nil {
		return "source_config_changed"
	}
	publisher, ok := a.publisher.(interface {
		PublishOriginal(context.Context, uuid.UUID, uuid.UUID, uuid.UUID, string) (model.Release, error)
	})
	if !ok || a.cfg.BuildsRoot == "" {
		return "publication_unavailable"
	}
	source, err := a.cfg.CaddyControl(ctx, caddymanage.Request{Operation: "original-snapshot", SiteKey: c.SourceKey, SiteID: id.String(), ExpectedDigest: m.SourceDigest})
	if err != nil {
		return caddyErrorCode(err)
	}
	if source.OriginalRoot == "" || source.OriginalDigest == "" {
		return "original_unavailable"
	}
	if buildID == nil {
		snapshotID, err := a.recordCaddyOriginal(ctx, id, actor, source)
		if err != nil {
			return "original_copy_failed"
		}
		buildID = &snapshotID
	}
	build, err := a.store.Builds.Get(ctx, *buildID)
	if err != nil || build.SiteID != id || build.SourceDigest != source.OriginalDigest {
		return "source_config_changed"
	}
	release, err := publisher.PublishOriginal(ctx, id, *buildID, actor, source.OriginalDigest)
	if err != nil || release.Status != model.ReleaseStatusLive {
		return "original_publication_failed"
	}
	return ""
}

func (a *API) recordCaddyOriginal(ctx context.Context, site, actor uuid.UUID, source caddymanage.Result) (uuid.UUID, error) {
	id := uuid.New()
	stage, err := staticpackage.BeginUpload(a.cfg.BuildsRoot, id)
	if err != nil {
		return uuid.Nil, err
	}
	defer stage.Close()
	keep, unknown := false, false
	defer func() {
		if !unknown {
			_ = stage.Finish(keep)
		}
	}()
	target := filepath.Join(stage.Dir, "artifacts")
	identity, err := staticpackage.SnapshotOriginal(ctx, source.OriginalRoot, target)
	if err != nil {
		return uuid.Nil, err
	}
	if identity.TreeDigest != source.OriginalDigest {
		return uuid.Nil, caddymanage.ErrConflict
	}
	if err = publicationmedia.FreezeTree(target); err != nil {
		return uuid.Nil, err
	}
	_, err = a.store.Builds.RecordOriginalPackage(ctx, site, actor, id, target, identity)
	if err != nil {
		recover, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancel()
		var verify error
		keep, verify = a.store.Builds.StaticPackageCommitted(recover, id)
		unknown = verify != nil
		return uuid.Nil, err
	}
	keep = true
	return id, nil
}
