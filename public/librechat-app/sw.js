/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-f5849e70'], (function (workbox) { 'use strict';

  importScripts("sw-heal.js");
  self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') {
      self.skipWaiting();
    }
  });

  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "registerSW.js",
    "revision": "402b66900e731ca748771b6fc5e7a068"
  }, {
    "url": "assets/Workspace.INDACpBJ.js",
    "revision": null
  }, {
    "url": "assets/Window.C1fJDen5.js",
    "revision": null
  }, {
    "url": "assets/width.ckv-kIpL.js",
    "revision": null
  }, {
    "url": "assets/virtualization.Bs7GFTDn.js",
    "revision": null
  }, {
    "url": "assets/Viewer.B4-92ru8.js",
    "revision": null
  }, {
    "url": "assets/vendor.8LebG7YO.js",
    "revision": null
  }, {
    "url": "assets/Variables.noSdrQCV.js",
    "revision": null
  }, {
    "url": "assets/validation.JbEM8roh.js",
    "revision": null
  }, {
    "url": "assets/utils.CpLWcQTQ.js",
    "revision": null
  }, {
    "url": "assets/utils.C5jltiPX.js",
    "revision": null
  }, {
    "url": "assets/utilities.BIEMKVC2.js",
    "revision": null
  }, {
    "url": "assets/useWorkspacePresentation.DOrUERK9.js",
    "revision": null
  }, {
    "url": "assets/useUnifiedSidebarLinks.5eoO5idO.js",
    "revision": null
  }, {
    "url": "assets/useSelectMention.BV1HB9jc.js",
    "revision": null
  }, {
    "url": "assets/useRunSync.zpu0JuP8.js",
    "revision": null
  }, {
    "url": "assets/useResetNewConvo.CsCVOdQv.js",
    "revision": null
  }, {
    "url": "assets/useReportLosses.eYhiRPOb.js",
    "revision": null
  }, {
    "url": "assets/useProjectMenuItem.D9SWBjhH.js",
    "revision": null
  }, {
    "url": "assets/useFollowScroll.Cu2yIcjy.js",
    "revision": null
  }, {
    "url": "assets/useDocumentDirection.BAIYEPCO.js",
    "revision": null
  }, {
    "url": "assets/useDeadline.D-fi0MEe.js",
    "revision": null
  }, {
    "url": "assets/useAuthRedirect.04ndWwBP.js",
    "revision": null
  }, {
    "url": "assets/useAskAnswerMode.Dn4GpEtH.js",
    "revision": null
  }, {
    "url": "assets/undockedWindow.C7nUVNkj.js",
    "revision": null
  }, {
    "url": "assets/ToolMermaidArtifact.DSM59zLo.js",
    "revision": null
  }, {
    "url": "assets/ToolMermaidArtifact.CMzH5TVb.css",
    "revision": null
  }, {
    "url": "assets/ToolDialogs.D14CBnBc.js",
    "revision": null
  }, {
    "url": "assets/Tokens.DOeRk90i.js",
    "revision": null
  }, {
    "url": "assets/Toggle.O9diPLKa.js",
    "revision": null
  }, {
    "url": "assets/Thinking.zHBsXSUy.js",
    "revision": null
  }, {
    "url": "assets/tanstack-vendor.V0rr5UXv.js",
    "revision": null
  }, {
    "url": "assets/tanstack-vendor.SZ01h9LX.js",
    "revision": null
  }, {
    "url": "assets/Tabs.C1z9vot6.js",
    "revision": null
  }, {
    "url": "assets/styles.97Vhcu4S.js",
    "revision": null
  }, {
    "url": "assets/store.BK8jf_Pn.js",
    "revision": null
  }, {
    "url": "assets/state.Cw_gIv4n.js",
    "revision": null
  }, {
    "url": "assets/state.CSz8SdQU.js",
    "revision": null
  }, {
    "url": "assets/state.CqF_SIVh.js",
    "revision": null
  }, {
    "url": "assets/Stage.CbXR3nIo.js",
    "revision": null
  }, {
    "url": "assets/SkillsCommand.zOHGnj5v.js",
    "revision": null
  }, {
    "url": "assets/Skills.OYzcQ3aC.js",
    "revision": null
  }, {
    "url": "assets/SkillDialog.By2ASic-.js",
    "revision": null
  }, {
    "url": "assets/sidebarPresentation.ELenNFVZ.js",
    "revision": null
  }, {
    "url": "assets/sidebarLabels.F5Fh3ud8.js",
    "revision": null
  }, {
    "url": "assets/shown.BvzsEo8o.js",
    "revision": null
  }, {
    "url": "assets/Shell.PWx0MIXT.js",
    "revision": null
  }, {
    "url": "assets/Shell.PG6iJX8r.css",
    "revision": null
  }, {
    "url": "assets/Shell.C925bFB3.js",
    "revision": null
  }, {
    "url": "assets/Shell.BOb-tkG9.js",
    "revision": null
  }, {
    "url": "assets/ShareView.BxQT0Qwd.js",
    "revision": null
  }, {
    "url": "assets/ShareRoute.DZMRGGsn.js",
    "revision": null
  }, {
    "url": "assets/shared-libs.DEFCtZOw.js",
    "revision": null
  }, {
    "url": "assets/SetupPage.DhJbV7HW.js",
    "revision": null
  }, {
    "url": "assets/settled.BvzEHpYY.js",
    "revision": null
  }, {
    "url": "assets/SetKeyDialog.BgOiir5m.js",
    "revision": null
  }, {
    "url": "assets/security-ui.CmuZL2L1.js",
    "revision": null
  }, {
    "url": "assets/Sections.D83lxhoQ.js",
    "revision": null
  }, {
    "url": "assets/SearchContent.s7dcmlX-.js",
    "revision": null
  }, {
    "url": "assets/Search.DIMrVf7P.js",
    "revision": null
  }, {
    "url": "assets/ScrollToBottom.DlctCIhh.js",
    "revision": null
  }, {
    "url": "assets/sandpack.Cigf_Ne1.js",
    "revision": null
  }, {
    "url": "assets/SandboxArtifactTabs.DRp9AJHa.js",
    "revision": null
  }, {
    "url": "assets/runtime-shims.CMMGDTh8.js",
    "revision": null
  }, {
    "url": "assets/RunNow.DMsDOIxl.js",
    "revision": null
  }, {
    "url": "assets/routing.XeYNYkcD.js",
    "revision": null
  }, {
    "url": "assets/routing.neKZMbrQ.js",
    "revision": null
  }, {
    "url": "assets/route.Cwzs20dO.js",
    "revision": null
  }, {
    "url": "assets/rolldown-runtime.BCiCTKAo.js",
    "revision": null
  }, {
    "url": "assets/reveal.ajivcvW6.js",
    "revision": null
  }, {
    "url": "assets/ResumeAuthorHeader.XjZV7JQp.js",
    "revision": null
  }, {
    "url": "assets/ResponseReviewRoute.D_mZyWiQ.js",
    "revision": null
  }, {
    "url": "assets/Remove.CblWTc8Z.js",
    "revision": null
  }, {
    "url": "assets/reload.BnX8p6pb.js",
    "revision": null
  }, {
    "url": "assets/register.BJKUV2-Z.js",
    "revision": null
  }, {
    "url": "assets/ReadFileCall.uqH9V0Rc.js",
    "revision": null
  }, {
    "url": "assets/react-vtree.DutaIEZw.js",
    "revision": null
  }, {
    "url": "assets/react-interactions.BEQFCuzE.js",
    "revision": null
  }, {
    "url": "assets/radix-ui.CY7MNpxm.js",
    "revision": null
  }, {
    "url": "assets/queries.CdF-N0Z6.js",
    "revision": null
  }, {
    "url": "assets/Provider.DAdIDFAZ.js",
    "revision": null
  }, {
    "url": "assets/PromptsCommand.Cj8CA8bA.js",
    "revision": null
  }, {
    "url": "assets/Prompts.CrTtszrC.js",
    "revision": null
  }, {
    "url": "assets/PromptDialog.mdpPBW2X.js",
    "revision": null
  }, {
    "url": "assets/ProjectsView.FOQ5erCS.js",
    "revision": null
  }, {
    "url": "assets/ProjectSettingsDialog.ZfH6CL5F.js",
    "revision": null
  }, {
    "url": "assets/Projects.CR_ltSuW.js",
    "revision": null
  }, {
    "url": "assets/ProjectChatRoute.BXgJYJWW.js",
    "revision": null
  }, {
    "url": "assets/privacy.R-y8fcdj.js",
    "revision": null
  }, {
    "url": "assets/polyfills.CrH_5H_p.js",
    "revision": null
  }, {
    "url": "assets/policies.Bv7dU8Se.js",
    "revision": null
  }, {
    "url": "assets/pending.a32-8rlB.js",
    "revision": null
  }, {
    "url": "assets/panel.yNfoDz8W.js",
    "revision": null
  }, {
    "url": "assets/Panel.CsQflVF4.js",
    "revision": null
  }, {
    "url": "assets/Panel.C33_Xngp.js",
    "revision": null
  }, {
    "url": "assets/Panel.BI8IypfQ.js",
    "revision": null
  }, {
    "url": "assets/panel.3Y2mlxp4.js",
    "revision": null
  }, {
    "url": "assets/Page.DglEpyDJ.js",
    "revision": null
  }, {
    "url": "assets/offer.2GaHEUjW.js",
    "revision": null
  }, {
    "url": "assets/notificationPosition.CIy32WnP.js",
    "revision": null
  }, {
    "url": "assets/names.D3z36k8v.js",
    "revision": null
  }, {
    "url": "assets/mutations.DKTFe5Ye.js",
    "revision": null
  }, {
    "url": "assets/ModelSelector.Cu5gqlNX.js",
    "revision": null
  }, {
    "url": "assets/MinimalHoverButtons.1Wb1ovyF.js",
    "revision": null
  }, {
    "url": "assets/MineFilterToggle.xGbw9ZQS.js",
    "revision": null
  }, {
    "url": "assets/messages.BXslDETU.js",
    "revision": null
  }, {
    "url": "assets/MessageIcon.BZDto5MD.js",
    "revision": null
  }, {
    "url": "assets/MessageContent.BNzNm5c2.js",
    "revision": null
  }, {
    "url": "assets/MessageBody.LjbNPDwp.js",
    "revision": null
  }, {
    "url": "assets/mermaid.bo_4Bzm0.js",
    "revision": null
  }, {
    "url": "assets/Menu.Bh7D0iVd.js",
    "revision": null
  }, {
    "url": "assets/Mention.BNe-gEah.js",
    "revision": null
  }, {
    "url": "assets/MCPServerStatusIcon.CjiZKg1Z.js",
    "revision": null
  }, {
    "url": "assets/MCPServerDialog.DdWYI5jz.js",
    "revision": null
  }, {
    "url": "assets/MCPServerContact.CDKbwh4v.js",
    "revision": null
  }, {
    "url": "assets/MCPConfigDialog.C0wC-q4f.js",
    "revision": null
  }, {
    "url": "assets/MCPBuilderPanel.gQzIJx-F.js",
    "revision": null
  }, {
    "url": "assets/MCPAppFrame.DzpgWZyl.js",
    "revision": null
  }, {
    "url": "assets/mcp-ui.I51mKd4i.js",
    "revision": null
  }, {
    "url": "assets/mcp-apps.qya-JEID.js",
    "revision": null
  }, {
    "url": "assets/math-katex.DD3EMW4F.js",
    "revision": null
  }, {
    "url": "assets/math-katex.C5_YvI3e.css",
    "revision": null
  }, {
    "url": "assets/Markup.CB2n8Jkc.js",
    "revision": null
  }, {
    "url": "assets/MarketplaceV2.DRZ9Hrdq.js",
    "revision": null
  }, {
    "url": "assets/MarketplaceV2.D7mTveMn.css",
    "revision": null
  }, {
    "url": "assets/markdown_highlight.DWy_E8kc.js",
    "revision": null
  }, {
    "url": "assets/markdown-processing.CuU4E4cf.js",
    "revision": null
  }, {
    "url": "assets/markdown-processing.BYaXlg8o.js",
    "revision": null
  }, {
    "url": "assets/lodash-es.CUM8rXBs.js",
    "revision": null
  }, {
    "url": "assets/Loading.DSRruvST.js",
    "revision": null
  }, {
    "url": "assets/Live.DSl0tbdx.js",
    "revision": null
  }, {
    "url": "assets/linkTicket.ofBrIbuT.js",
    "revision": null
  }, {
    "url": "assets/links.gRM_KNx8.js",
    "revision": null
  }, {
    "url": "assets/links.CnE1ixpS.js",
    "revision": null
  }, {
    "url": "assets/links.7i9aAZbG.js",
    "revision": null
  }, {
    "url": "assets/LinkDialog.DEd88nrs.js",
    "revision": null
  }, {
    "url": "assets/lazy.EfdLz7ks.js",
    "revision": null
  }, {
    "url": "assets/Langfuse.dY6CwnZc.js",
    "revision": null
  }, {
    "url": "assets/labels.B02XOk4k.js",
    "revision": null
  }, {
    "url": "assets/kinds.ClOk1UYB.js",
    "revision": null
  }, {
    "url": "assets/InsightsLink.DE5O477c.js",
    "revision": null
  }, {
    "url": "assets/Insights.BrIpKhGf.js",
    "revision": null
  }, {
    "url": "assets/input.Bx1Bvmjl.js",
    "revision": null
  }, {
    "url": "assets/index.H2RebwBy.css",
    "revision": null
  }, {
    "url": "assets/index.Dxk9ydvR.js",
    "revision": null
  }, {
    "url": "assets/i18n.DzsThwYa.js",
    "revision": null
  }, {
    "url": "assets/http-client.CRQ46Sh9.js",
    "revision": null
  }, {
    "url": "assets/hosts.2hN94Q-R.js",
    "revision": null
  }, {
    "url": "assets/HeldSend.CWYjtS8W.js",
    "revision": null
  }, {
    "url": "assets/heicConverter.BI4gf0Jz.js",
    "revision": null
  }, {
    "url": "assets/heic-converter.pprv61aI.js",
    "revision": null
  }, {
    "url": "assets/headlessui.CMS1aPXs.js",
    "revision": null
  }, {
    "url": "assets/GrantDialog.BuzTdf2A.js",
    "revision": null
  }, {
    "url": "assets/Gate.DNBnbCVY.js",
    "revision": null
  }, {
    "url": "assets/Frame.BSpYl4sj.js",
    "revision": null
  }, {
    "url": "assets/forms.Cj2-c1TJ.js",
    "revision": null
  }, {
    "url": "assets/format.B6zsjM_I.js",
    "revision": null
  }, {
    "url": "assets/Followed.BmlbCWJr.js",
    "revision": null
  }, {
    "url": "assets/filtering.fOvLwt1p.js",
    "revision": null
  }, {
    "url": "assets/FilePreviewDialog.CgUerY21.js",
    "revision": null
  }, {
    "url": "assets/File.BflgpEM2.js",
    "revision": null
  }, {
    "url": "assets/export-tools.C5i7yqj7.js",
    "revision": null
  }, {
    "url": "assets/EventsConnect.DzXUv52w.js",
    "revision": null
  }, {
    "url": "assets/Events.CkL7GZc6.js",
    "revision": null
  }, {
    "url": "assets/EventGrant.CkMVI5rk.js",
    "revision": null
  }, {
    "url": "assets/errors.DZBt5TOU.js",
    "revision": null
  }, {
    "url": "assets/ErrorDisplay.DIURa3rh.js",
    "revision": null
  }, {
    "url": "assets/Endpoints.jcFtdg3W.js",
    "revision": null
  }, {
    "url": "assets/EndpointIcon.Bjv_9bzD.js",
    "revision": null
  }, {
    "url": "assets/Editor.PWMtloBY.js",
    "revision": null
  }, {
    "url": "assets/duringRun.BD9UV2MR.js",
    "revision": null
  }, {
    "url": "assets/duration.yXCqBXed.js",
    "revision": null
  }, {
    "url": "assets/drafts.DVmSTsoE.js",
    "revision": null
  }, {
    "url": "assets/Draft.CzzTOiRP.js",
    "revision": null
  }, {
    "url": "assets/DiscordResult.qxlcJ6HO.js",
    "revision": null
  }, {
    "url": "assets/DiscordInstall.CQP_4CxP.js",
    "revision": null
  }, {
    "url": "assets/dialogs.NwLYr8Ty.js",
    "revision": null
  }, {
    "url": "assets/Dialog.qYgTRbuG.css",
    "revision": null
  }, {
    "url": "assets/Dialog.DVusaZq1.js",
    "revision": null
  }, {
    "url": "assets/Dialog.DNrqk0YI.js",
    "revision": null
  }, {
    "url": "assets/Dialog.1HmiTwi0.js",
    "revision": null
  }, {
    "url": "assets/Description.Cz8BpYoG.js",
    "revision": null
  }, {
    "url": "assets/date-utils.DQgXhkjM.js",
    "revision": null
  }, {
    "url": "assets/ConversationEndpointIcon.OvRbUso6.js",
    "revision": null
  }, {
    "url": "assets/conversation.D_R-dcdY.js",
    "revision": null
  }, {
    "url": "assets/contentRenderer.BiezGByA.js",
    "revision": null
  }, {
    "url": "assets/Content.D_0tLK2H.js",
    "revision": null
  }, {
    "url": "assets/Content.B_AnjFAi.css",
    "revision": null
  }, {
    "url": "assets/Consent.SgCbUrmL.js",
    "revision": null
  }, {
    "url": "assets/Connection.B4D-tT-W.js",
    "revision": null
  }, {
    "url": "assets/Connect.Ch2zhj5i.js",
    "revision": null
  }, {
    "url": "assets/ComposerPreferencesContext.CrUncVq8.js",
    "revision": null
  }, {
    "url": "assets/components.t85vqpUi.js",
    "revision": null
  }, {
    "url": "assets/CodeWorkspaceMenu.OwniDyU1.js",
    "revision": null
  }, {
    "url": "assets/codemirror-core.nyPVFxsG.js",
    "revision": null
  }, {
    "url": "assets/CodeApprovalMenu.FDjR-0wO.js",
    "revision": null
  }, {
    "url": "assets/code-editor.CHeqzZXq.js",
    "revision": null
  }, {
    "url": "assets/clock.Cdjv_3P5.js",
    "revision": null
  }, {
    "url": "assets/chip.C1irR5UV.js",
    "revision": null
  }, {
    "url": "assets/Chats.BtkAcPeA.js",
    "revision": null
  }, {
    "url": "assets/ChatFilterMenu.DiN7ZF-1.js",
    "revision": null
  }, {
    "url": "assets/chat-boot.C5uFAp65.js",
    "revision": null
  }, {
    "url": "assets/ChannelStatus.InP3O1Bx.js",
    "revision": null
  }, {
    "url": "assets/ChannelLinkResult.yzgMuJRU.js",
    "revision": null
  }, {
    "url": "assets/browser.CP8_hM4M.js",
    "revision": null
  }, {
    "url": "assets/Bridge.Yg_fya-0.js",
    "revision": null
  }, {
    "url": "assets/Bookmarks.jfUs95l1.js",
    "revision": null
  }, {
    "url": "assets/BookmarkPanel.C3jOCEAO.js",
    "revision": null
  }, {
    "url": "assets/BackgroundSignInRoute.DHa888A1.js",
    "revision": null
  }, {
    "url": "assets/BackgroundSignIn.BUFHTzK2.js",
    "revision": null
  }, {
    "url": "assets/BackButton.CpXBNFzX.js",
    "revision": null
  }, {
    "url": "assets/Away.CeMWdmYG.js",
    "revision": null
  }, {
    "url": "assets/avatars.B0RpXN-r.js",
    "revision": null
  }, {
    "url": "assets/autoScroll.BJwQFv6f.js",
    "revision": null
  }, {
    "url": "assets/Automations.UWbVm4Z-.js",
    "revision": null
  }, {
    "url": "assets/AuthorHeader.Cymc5hiJ.js",
    "revision": null
  }, {
    "url": "assets/AskUserQuestionPopover.B9Mer8TC.js",
    "revision": null
  }, {
    "url": "assets/Artifacts.BnPioRkz.css",
    "revision": null
  }, {
    "url": "assets/Artifacts.BEdkKOLi.js",
    "revision": null
  }, {
    "url": "assets/ArtifactCodeEditor.VTtoIeMb.js",
    "revision": null
  }, {
    "url": "assets/Artifact.DKfaarYl.js",
    "revision": null
  }, {
    "url": "assets/Appearance.B1kUjGiR.js",
    "revision": null
  }, {
    "url": "assets/ApiKeyDialog.Dlye3qbb.js",
    "revision": null
  }, {
    "url": "assets/AnnouncerContext.SF0pD_rJ.js",
    "revision": null
  }, {
    "url": "assets/animations.Ci5qr0kC.js",
    "revision": null
  }, {
    "url": "assets/AnalyticsConsent.DVowfjg8.js",
    "revision": null
  }, {
    "url": "assets/Agents.q-zfjgWo.js",
    "revision": null
  }, {
    "url": "assets/AgentPanelSwitch.7fS2WSvV.js",
    "revision": null
  }, {
    "url": "assets/AgentPanel.jxcmn7_O.js",
    "revision": null
  }, {
    "url": "assets/AgentPanel.Bmyt0pFM.css",
    "revision": null
  }, {
    "url": "assets/ActivityDate.DGaDEVlD.js",
    "revision": null
  }, {
    "url": "assets/AccountSettings.BwdI6uHj.js",
    "revision": null
  }, {
    "url": "assets/access.Coi-Tyky.js",
    "revision": null
  }, {
    "url": "assets/favicon-32x32.png",
    "revision": "eb123edfbf0477095fce9a584c3552bf"
  }, {
    "url": "assets/favicon-16x16.png",
    "revision": "576d6a43e8f233d830de116024acf33d"
  }, {
    "url": "assets/icon-192x192.png",
    "revision": "defb5ac1edae8315e15bd8053fed102a"
  }, {
    "url": "assets/apple-touch-icon-180x180.png",
    "revision": "0265dbac793fe970021036ddfa50861e"
  }, {
    "url": "assets/maskable-icon.png",
    "revision": "dbe693d9dec612cbb6e6c146e8b73cb3"
  }, {
    "url": "manifest.webmanifest",
    "revision": "0d285a51efd12fdba7f1fd10e3655e09"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(({
    url
  }) => /\/assets\/locale-[^/]+\.js$/.test(url.pathname), new workbox.StaleWhileRevalidate({
    "cacheName": "locale-chunks",
    plugins: [new workbox.CacheableResponsePlugin({
      statuses: [0, 200]
    }), new workbox.ExpirationPlugin({
      maxEntries: 80,
      maxAgeSeconds: 2592000
    })]
  }), 'GET');

}));
//# sourceMappingURL=sw.js.map
//# sourceMappingURL=sw.js.map
