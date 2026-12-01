package cli

import (
	"context"
	"errors"

	"github.com/skyrocketingHong/FuyaoManager/backend/internal/caddymanage"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/model"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/siteprovision"
	"github.com/skyrocketingHong/FuyaoManager/backend/internal/store"
)

func materializeManagedOrigin(ctx context.Context, st *store.Store, control func(context.Context, caddymanage.Request) (caddymanage.Result, error), build model.Build, configRoot string) error {
	site, err := st.GetCaddySite(ctx, build.SiteID, build.RequestedBy)
	if errors.Is(err, store.ErrNotFound) {
		return nil
	}
	if err != nil {
		return err
	}
	if !site.Present || caddymanage.ManagedSiteKind(site.SourceKey) != "static" {
		return nil
	}
	result, err := control(ctx, caddymanage.Request{Operation: "inspect", SiteKey: site.SourceKey})
	if err != nil {
		return err
	}
	if result.OriginURL == "" {
		return nil
	}
	return siteprovision.UseManagedWebsiteOrigin(configRoot, result.OriginURL)
}
