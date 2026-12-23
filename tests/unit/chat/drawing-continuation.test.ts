import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import sharp from "sharp";
import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import { runLunaStudioTurn } from "../../eval/support/luna-single-workflow";
import { LUNA_SINGLE } from "../../eval/support/luna-single-adapter";

const auth = vi.hoisted(() => ({ database: null as SupabaseClient | null, id: "" }));
vi.mock("@/lib/supabase/server", () => ({ currentUser: async () => ({ id: auth.id }), supabaseServer: async () => auth.database }));

const shell = { phases:["facades"], readings:[], plan:{
  title:"Façade – Bibliothèque",references:[{source:0,role:"geometry",side:null,note:"Plan and section"}],
  referenceFeatures:[{source:0,kind:"window",label:"Façade bays"}],
  levels:[{name:"Entrée",height:3.12,slabThickness:.18,perimeter:[[0,0],[16,0],[16,8],[0,8]].map(at=>({at,thickness:.22,visibleIn:[0]}))}],
  roof:{kind:"flat",pitchDeg:0},materials:{walls:"#dadada",floor:"#ebdaca",ceiling:"#eeeedd",roof:"#dddddd"}
}};
const windows = {sequence:1,patterns:[{levels:[0],edges:[0],windowRun:{count:3,offset:1,spacing:5,width:3,height:1.5,sill:.8,visibleIn:[0]}}]};
const call = (name:string,args:object,id:string)=>({type:"function_call",name,arguments:JSON.stringify(args),call_id:id});
const facade = "append_reference_facades";
const prompt = "Reconstruct the attached building from floor plans and façade drawings. 建築";
it.each([false,true])("keeps a truncated batch out of the model and resumes only the pending stage (later turn %s)",async later=>{
  const directory=mkdtempSync(join(tmpdir(),"drawing-checkpoint-"));
  const bytes=await sharp({create:{width:64,height:64,channels:3,background:"#eeeeee"}}).png().toBuffer();
  const attachment={id:"one",name:"Élévation.png",kind:"image" as const,mime:"image/png",sizeBytes:bytes.length,
    dataUrl:"data:image/png;base64,"+bytes.toString("base64")};
  const tools:string[][]=[];
  const payloads:string[]=[];
  let step=0;
  const run=(first:boolean)=>runLunaStudioTurn({
    directory,message:first?prompt:"Continue the saved model",attachments:first?[attachment]:[],
    setAuth:(database,id)=>{auth.database=database;auth.id=id;},
    send:async(path,request)=>{
      if(path)return Response.json({input_tokens:100});
      const body=request as {tools:{name:string}[]};
      tools.push(body.tools.map(t=>t.name));
      payloads.push(JSON.stringify(body));
      const current=step++;
      const truncated=current>=1 && current<=(later?3:1);
      const output=current===0?[call("start_reference_drawing",shell,"shell")]:truncated?
        [call(facade,windows,"must-not-execute"),{type:"function_call",name:facade,call_id:"bad",arguments:'{"sequence":'}]:
        current===(later?4:2)?[call(facade,windows,"valid")]:[{type:"message",content:[{type:"output_text",text:"Entrée terminée."}]}];
      return Response.json({status:truncated?"incomplete":"completed",model:LUNA_SINGLE.model,service_tier:"default",
        usage:{input_tokens:100,output_tokens:20},output});
    }
  });
  try {
    const initial=await run(true);
    expect(payloads[0]).toContain(prompt);
    expect(tools[0]).toEqual(["start_reference_drawing"]);
    if(later){
      expect(initial.turn.assistantMessage.blocks.some(b=>b.type==="artifact_3d")).toBe(false);
      expect(initial.turn.savedArtifactId).toBeTruthy();
    }
    const {turn}=later?await run(false):initial;
    if (later) expect(payloads[4].includes(attachment.dataUrl)).toBe(true);
    expect(tools.slice(1,later?5:3)).toEqual(Array(later?4:2).fill([facade]));
    expect(payloads.join("")).not.toContain("must-not-execute");
    expect(turn.savedArtifactId).toBeTruthy();
    const artifact=turn.assistantMessage.blocks.find(b=>b.type==="artifact_3d"&&!b.previewOnly);
    expect(artifact).toMatchObject({geometry:{levels:[{name:"Entrée"}]}});
    if(artifact?.type==="artifact_3d") expect(artifact.geometry?.openings).toHaveLength(3);
    expect(turn.assistantMessage.toolCalls?.filter(c=>c.name===facade)).toHaveLength(1);
  } finally { rmSync(directory,{recursive:true,force:true}); }
},30000);
