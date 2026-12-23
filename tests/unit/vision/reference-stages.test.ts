import { describe, expect, it } from "vitest";
import { ArchitecturalDraft, chatToolDeclarations, executeArchitecturalTool, type ArchitecturalToolContext } from "@/lib/vision/tools";
import { Geometry } from "@/lib/vision/schemas";
import { renderModelViewsAsync } from "@/lib/geometry/software-render";
import { damagedText, decodeUtf8 } from "@/lib/chat/utf8";
import { uniformStoreyHeightFact } from "@/lib/vision/answers";

const shell = {
  plan: {
    title:"Galerie façade 北", references:[{source:0,role:"geometry",side:null,note:"Plan"},{source:1,role:"detail",side:"front",note:"Section"}],
    referenceFeatures:[{source:0,kind:"wall",label:"Envelope"},{source:1,kind:"window",label:"Glazing",level:1}],
    levels:[{name:"Entry",slabThickness:.21,visibleIn:[0],perimeter:[[0,0],[12,0],[12,9],[0,9]].map(at=>({at,thickness:.21,visibleIn:[0]}))}],
    roof:{kind:"flat",pitchDeg:0},materials:{walls:"#dadada",floor:"#ebdaca",ceiling:"#eeeedd",roof:"#dddddd"},
  },
  phases:["storeys","facades","details"],
  readings:[
    {source:0,view:"plan",key:"entry",reading:"west"},{source:1,view:"front",key:"entry",reading:"east"},
    {source:0,view:"schedule",key:"height",reading:"3.048"},{source:1,view:"section",key:"height",reading:"3.05",precision:.01},
  ]
};
const make = (): ArchitecturalToolContext => ({sourceCount:2,referenceBuild:true,stagedReference:true,
  facts:[uniformStoreyHeightFact("Each floor is 10 feet high.")!]});
const bays = {levels:[0,1],edges:[0,2],windowRun:{count:3,offset:1,spacing:4,width:2,height:1.5,sill:.84,visibleIn:[1]}};

describe("drawing checkpoints",()=>{
  it("persists accepted batches, rejects replays, and expands shared bays and components atomically",async()=>{
    let ctx=make();
    const call=(name:string,args:object)=>executeArchitecturalTool(name,args,ctx);
    expect(chatToolDeclarations(ctx,true).map(t=>t.name)).toEqual(["start_reference_drawing"]);
    expect(call("start_reference_drawing",shell)).toMatchObject({ok:true,data:{sequence:1}});
    expect(ctx.drawing?.conflicts).toEqual(["entry: 1/plan west vs 2/front east"]);
    const copy={sequence:1,copies:[{from:0,name:"Upper",height:9}]};
    expect(call("append_reference_storeys",copy)).toMatchObject({ok:true});
    expect(call("append_reference_storeys",copy).ok).toBe(false);
    const draft=ArchitecturalDraft.parse(JSON.parse(JSON.stringify({plan:ctx.plan,drawing:ctx.drawing})));
    ctx={...make(),plan:draft.plan,drawing:draft.drawing};
    const before=JSON.stringify(ctx);
    expect(call("append_reference_facades",{sequence:2,patterns:[bays,bays]}).ok).toBe(false);
    expect(call("append_reference_facades",{sequence:2,patterns:[{...bays,levels:[6]}]}).ok).toBe(false);
    expect(JSON.stringify(ctx)).toBe(before);
    expect(call("append_reference_facades",{sequence:2,patterns:[bays]})).toMatchObject({ok:true});
    expect(call("append_reference_details",{sequence:3,forms:[{kind:"custom"}]}).ok).toBe(false);
    expect(ctx.model).toBeUndefined();
    const trees={sequence:3,more:true,arrays:[{prototype:{label:"Allée",type:"landscape",shape:"tree",width:2,height:4,at:[2,-3]},step:[4,0],count:3}]};
    expect(call("append_reference_details",trees)).toMatchObject({ok:true});
    expect(call("append_reference_details",trees).ok).toBe(false);
    const batch={sequence:4,uses:[{sourceLabel:"Allée-1",label:"East",at:[15,3],level:0}]};
    expect(call("append_reference_details",batch)).toMatchObject({ok:true});
    expect(ctx.compiledPlan?.components?.map(c=>c.label)).toEqual(["Allée-1","Allée-2","Allée-3","East"]);
    expect(ctx.model?.levels?.map(l=>l.height)).toEqual([3.048,3.048]);
    expect(ctx.model?.openings).toHaveLength(12);
    const saved=JSON.stringify(ctx.model);
    expect(call("append_reference_details",batch).ok).toBe(false);
    const model=Geometry.parse(JSON.parse(saved));
    const views=await renderModelViewsAsync(model,["front","left"],{width:320,height:240});
    expect(views[0].pngBase64).not.toEqual(views[1].pngBase64);
    expect(JSON.stringify(ctx.model)).toBe(saved);
    expect(model.openings.map(o=>o.id)).toEqual(ctx.model?.openings.map(o=>o.id));
  });
  it("keeps bay pitch on a rounded run and rejects an actual overrun without consuming the batch",()=>{
    const ctx=make();
    const start={...shell, phases:["facades"],plan:{...shell.plan,referenceFeatures:shell.plan.referenceFeatures.slice(0,1)}};
    expect(executeArchitecturalTool("start_reference_drawing",start,ctx).ok).toBe(true);
    const run=(offset:number)=>executeArchitecturalTool("append_reference_facades",{sequence:1,patterns:[
      {...bays,levels:[0],edges:[0],windowRun:{...bays.windowRun,offset}}
    ]},ctx);
    expect(run(2.1).ok).toBe(false);
    expect(ctx.model).toBeUndefined();
    expect(run(2.005)).toMatchObject({ok:true});
    expect(ctx.model?.openings.map(o=>Math.round(o.offset*1000))).toEqual([2000,6000,10000]);
  });
  it("rejects conflicting dependencies and unindexed drawings",()=>{
    const ctx=make();
    for(const invalid of [{phases:["circulation","storeys"]},{readings:[{...shell.readings[0],source:3}]}])
      expect(executeArchitecturalTool("start_reference_drawing",{...shell,...invalid},ctx).ok).toBe(false);
    expect(ctx.plan).toBeUndefined();
  });
  it("round trips original UTF-8 and rejects invalid bytes and the observed double encoding",()=>{
    const text="façade — école • 建築 🏠";
    expect(decodeUtf8(new TextEncoder().encode(text))).toBe(text);
    expect(damagedText(text)).toBe(false);
    expect(damagedText("fa\u00c3\u00a7ade")).toBe(true);
    expect(()=>decodeUtf8(Uint8Array.of(0xc3,0x28))).toThrow();
  });
});
