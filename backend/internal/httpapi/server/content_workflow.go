package server

import (
	"context"
	"net/http"

	"github.com/google/uuid"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/content"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/httpapi/httprequest"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func (a *API) postRevisionTarget(w http.ResponseWriter, r *http.Request, auth store.AuthSession) (uuid.UUID, uuid.UUID, bool) {
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return uuid.Nil, uuid.Nil, false
	}
	post, err := a.content.GetPost(target.ID, r.PathValue("postPath"))
	if err != nil {
		writeContentError(w, err, "Failed to read the post.")
		return uuid.Nil, uuid.Nil, false
	}
	id, err := uuid.Parse(post.ID)
	if err != nil || id == uuid.Nil {
		writeContentError(w, content.ErrNotFound, "This post has no database revision history.")
		return uuid.Nil, uuid.Nil, false
	}
	scope := target.ID
	if !a.platformScope {
		sources, err := a.store.GetContentSources(r.Context(), target.ID)
		if err != nil {
			writeContentError(w, err, "Failed to resolve the post source.")
			return uuid.Nil, uuid.Nil, false
		}
		if sources.Sources.Posts == "platform" {
			scope = content.PlatformScopeID
		}
	}
	return scope, id, true
}

func (a *API) handleListPostRevisions(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	scope, id, ok := a.postRevisionTarget(w, r, auth)
	if !ok {
		return
	}
	revisions, err := a.store.Blog.ListPostRevisions(r.Context(), scope, id)
	if err != nil {
		writeContentError(w, err, "Failed to load post revisions.")
		return
	}
	if revisions == nil {
		revisions = []store.PostRevisionSummary{}
	}
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"revisions": revisions})
}

func (a *API) handleGetPostRevision(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	revisionID, err := uuid.Parse(r.PathValue("revisionId"))
	if err != nil || revisionID == uuid.Nil {
		httprequest.WriteProblem(w, http.StatusBadRequest, "invalid_revision_id", "The revision ID must be a UUID.")
		return
	}
	scope, id, ok := a.postRevisionTarget(w, r, auth)
	if !ok {
		return
	}
	post, err := a.store.Blog.GetPostRevision(r.Context(), scope, id, revisionID)
	if err != nil {
		writeContentError(w, err, "Failed to load the post revision.")
		return
	}
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"post": post})
}

type contentImpactSite struct {
	SiteID        uuid.UUID  `json:"siteId"`
	Name          string     `json:"name"`
	Scope         string     `json:"scope"`
	Status        string     `json:"status"`
	ReleaseID     *uuid.UUID `json:"releaseId,omitempty"`
	CanPreview    bool       `json:"canPreview"`
	CanDeploy     bool       `json:"canDeploy"`
	CurrentDigest string     `json:"currentDigest,omitempty"`
	LiveDigest    string     `json:"liveDigest,omitempty"`
}

func (a *API) handleContentImpact(w http.ResponseWriter, r *http.Request, auth store.AuthSession) {
	resource := r.PathValue("resource")
	switch resource {
	case "posts", "albums", "friends", "footprints":
	default:
		httprequest.WriteProblem(w, http.StatusBadRequest, "invalid_content_resource", "Select an editable content collection.")
		return
	}
	target, ok := a.contentTarget(w, r, auth, false)
	if !ok {
		return
	}
	ctx := r.Context()
	var records []store.SiteRecord
	var err error
	if a.platformScope {
		records, err = a.store.Sites.ListForUser(ctx, auth.User.ID)
	} else {
		var record store.SiteRecord
		record, err = a.store.Sites.GetForUser(ctx, target.ID, auth.User.ID)
		records = []store.SiteRecord{record}
	}
	if err != nil {
		writeSiteLookupError(w, err)
		return
	}
	var post content.Post
	if key := r.URL.Query().Get("postId"); key != "" {
		if resource != "posts" {
			httprequest.WriteProblem(w, http.StatusBadRequest, "invalid_content_resource", "An article can only be selected for posts.")
			return
		}
		post, err = a.content.GetPost(target.ID, key)
		if err != nil {
			writeContentError(w, err, "Failed to locate the post.")
			return
		}
	}
	result := make([]contentImpactSite, 0, len(records))
	digests := make(map[uuid.UUID]string)
	for _, record := range records {
		if record.Kind != "theme" && !(record.Kind == "static" && record.ManagementMode == "platform") {
			continue
		}
		siteID := record.Site.ID
		binding, err := a.store.GetContentSources(ctx, siteID)
		if err != nil {
			writeContentError(w, err, "Failed to resolve the content source.")
			return
		}
		scope := binding.Sources.Source(resource)
		if a.platformScope && scope != "platform" {
			continue
		}
		scopeID, source := siteID, a.content
		if scope == "platform" {
			scopeID, source = content.PlatformScopeID, a.cfg.PlatformContent
		}
		digest, found := digests[scopeID]
		if !found {
			digest, err = a.currentContentDigest(ctx, source, scopeID, resource, post)
			if err != nil {
				writeContentError(w, err, "Failed to read the saved content revision.")
				return
			}
			digests[scopeID] = digest
		}
		releaseID, frozenSources, inputs, err := a.store.LiveContentInputs(ctx, siteID, auth.User.ID)
		if err != nil {
			writeContentError(w, err, "Failed to read the live content revision.")
			return
		}
		row := contentImpactSite{SiteID: siteID, Name: record.Settings.Name, Scope: scope, CurrentDigest: digest}
		row.Status, row.LiveDigest = contentPublicationStatus(releaseID, frozenSources, inputs, resource, scope, post.ID, digest)
		if releaseID != uuid.Nil {
			row.ReleaseID = &releaseID
		}
		workspace := a.siteDTO(r, record, auth).Workspace
		canBuild := a.cfg.ContentTargetsEnabled && digest != "" && !post.Draft && workspace.Buildable && a.buildEnqueuer != nil
		row.CanPreview = canBuild && a.previews != nil && (record.Role == model.RoleOwner || record.Role == model.RoleEditor)
		row.CanDeploy = canBuild && workspace.Deployable
		result = append(result, row)
	}
	httprequest.WriteJSON(w, http.StatusOK, map[string]any{"sites": result})
}

func (a *API) currentContentDigest(ctx context.Context, source ContentStore, scope uuid.UUID, resource string, post content.Post) (string, error) {
	if resource == "posts" {
		if post.ID != "" {
			return post.Digest, nil
		}
		return a.store.Blog.PostCollectionDigest(ctx, scope)
	}
	if roots, ok := source.(interface{ ContentRoot(uuid.UUID) string }); ok {
		return content.CollectionDigest(roots.ContentRoot(scope), resource)
	}
	return "", nil
}

func contentPublicationStatus(releaseID uuid.UUID, frozenSources store.ContentSources, inputs *store.ContentInputs, resource, scope, postID, currentDigest string) (string, string) {
	if releaseID == uuid.Nil {
		return "unpublished", ""
	}
	if inputs == nil || currentDigest == "" {
		return "unknown", ""
	}
	if frozenSources.Source(resource) != scope {
		if postID != "" {
			return "unpublished", ""
		}
		return "changed", ""
	}
	digest := inputs.Collections[resource]
	if postID != "" {
		digest = inputs.Posts[postID]
		if digest == "" && inputs.Posts != nil {
			return "unpublished", ""
		}
	}
	if digest == "" {
		return "unknown", ""
	}
	if digest == currentDigest {
		return "current", digest
	}
	return "changed", digest
}
