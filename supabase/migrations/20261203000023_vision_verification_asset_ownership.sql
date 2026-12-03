-- Keep verification asset references inside the same private Vision session.
alter table public.vision_assets
  add constraint vision_assets_session_owner_unique unique (id, session_id, user_id);

update public.vision_verifications as report
set render_asset_id = null
where report.render_asset_id is not null
  and not exists (
    select 1 from public.vision_assets as asset
    where (asset.id, asset.session_id, asset.user_id) = (report.render_asset_id, report.session_id, report.user_id)
  );

alter table public.vision_verifications
  drop constraint vision_verifications_render_asset_id_fkey,
  add constraint vision_verifications_render_session_owner_fkey
    foreign key (render_asset_id, session_id, user_id)
    references public.vision_assets (id, session_id, user_id)
    on delete set null (render_asset_id);
