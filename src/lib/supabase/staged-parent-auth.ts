import "server-only";
import {createServerClient,type CookieOptions} from "@supabase/ssr";
import type {NextResponse} from "next/server";
import type {Database} from "@/types/database.types";

/** New Auth cookies are staged in memory until the learner credential is
 * consumed. A failed password/consume never publishes fresh parent cookies. */
export function createStagedParentAuth(){
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key)return null;
  const jar=new Map<string,{name:string;value:string;options:CookieOptions}>();
  const supabase=createServerClient<Database>(url,key,{cookies:{
    getAll:()=>[...jar.values()].map(({name,value})=>({name,value})),
    setAll:(items:{name:string;value:string;options:CookieOptions}[])=>{for(const item of items)jar.set(item.name,item);},
  }});
  return {supabase,commit(response:NextResponse){
    for(const item of jar.values())response.cookies.set(item.name,item.value,{...item.options,...(item.options.maxAge===0?{expires:new Date(0)}:{})});
  }};
}
