import { useEffect, useMemo, useRef } from 'react';
import { useOutletContext } from 'react-router-dom';
import { getConfigDefaults, PermissionTypes, Permissions } from 'librechat-data-provider';
import type { ContextType } from '~/common';
import { EndpointsMenu, ModelSpecsMenu, PresetsMenu, HeaderNewChat } from './Menus';
import { useGetStartupConfig } from '~/data-provider';
import { useChatContext } from '~/Providers';
import ExportAndShareMenu from './ExportAndShareMenu';
import { useMediaQuery, useHasAccess } from '~/hooks';
import HeaderOptions from './Input/HeaderOptions';
import BookmarkMenu from './Menus/BookmarkMenu';
import AddMultiConvo from './AddMultiConvo';

const defaultInterface = getConfigDefaults().interface;

export default function Header() {
  const { data: startupConfig } = useGetStartupConfig();
  const { navVisible } = useOutletContext<ContextType>();
  const modelSpecs = useMemo(() => startupConfig?.modelSpecs?.list ?? [], [startupConfig]);
  const interfaceConfig = useMemo(
    () => startupConfig?.interface ?? defaultInterface,
    [startupConfig],
  );

  const hasAccessToBookmarks = useHasAccess({
    permissionType: PermissionTypes.BOOKMARKS,
    permission: Permissions.USE,
  });

  const hasAccessToMultiConvo = useHasAccess({
    permissionType: PermissionTypes.MULTI_CONVO,
    permission: Permissions.USE,
  });

  const { conversation, setConversation } = useChatContext();
  const isSmallScreen = useMediaQuery('(max-width: 768px)');
  const lastSyncedModelRef = useRef<string | null>(null);
  const hydratedPrefRef = useRef(false);

  useEffect(() => {
    if (hydratedPrefRef.current) return;
    hydratedPrefRef.current = true;
    const convoId = conversation?.conversationId;
    const isUuid = typeof convoId === 'string' && /^[0-9a-f-]{36}$/i.test(convoId);
    const qs = isUuid ? `?conversationId=${encodeURIComponent(convoId)}` : '';
    fetch(`/api/librechat-fe/preferences${qs}`, { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.modelName && typeof data.modelName === 'string') {
          lastSyncedModelRef.current = data.modelName;
          setConversation((prev) => (prev ? { ...prev, model: data.modelName } : prev));
        }
      })
      .catch(() => {});
  }, [conversation?.conversationId, setConversation]);

  useEffect(() => {
    const model = conversation?.model;
    if (!model || model === lastSyncedModelRef.current) return;
    lastSyncedModelRef.current = model;
    const convoId = conversation?.conversationId;
    const isUuid = typeof convoId === 'string' && /^[0-9a-f-]{36}$/i.test(convoId);
    fetch('/api/librechat-fe/preferences', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        scope: isUuid ? 'conversation' : 'global',
        conversationId: isUuid ? convoId : undefined,
        modelName: model,
      }),
    }).catch(() => {});
  }, [conversation?.model, conversation?.conversationId]);

  return (
    <div className="sticky top-0 z-10 flex h-14 w-full items-center justify-between bg-white p-2 font-semibold dark:bg-gray-800 dark:text-white">
      <div className="hide-scrollbar flex w-full items-center justify-between gap-2 overflow-x-auto">
        <div className="flex items-center gap-2">
          {!navVisible && <HeaderNewChat />}
          {interfaceConfig.endpointsMenu === true && <EndpointsMenu />}
          {modelSpecs.length > 0 && <ModelSpecsMenu modelSpecs={modelSpecs} />}
          {<HeaderOptions interfaceConfig={interfaceConfig} />}
          {interfaceConfig.presets === true && <PresetsMenu />}
          {hasAccessToBookmarks === true && <BookmarkMenu />}
          {hasAccessToMultiConvo === true && <AddMultiConvo />}
          {isSmallScreen && (
            <ExportAndShareMenu
              isSharedButtonEnabled={startupConfig?.sharedLinksEnabled ?? false}
            />
          )}
        </div>
        {!isSmallScreen && (
          <ExportAndShareMenu isSharedButtonEnabled={startupConfig?.sharedLinksEnabled ?? false} />
        )}
      </div>
      {/* Empty div for spacing */}
      <div />
    </div>
  );
}
