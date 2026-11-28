import { createClient } from 'npm:@supabase/supabase-js@2';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS'};
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 const reply=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json'}});
 if(req.method!=='POST')return reply(405,{error:'POST only'});
 try{
  const authorization=req.headers.get('Authorization')||'';
  if(!authorization.startsWith('Bearer '))return reply(401,{error:'Authentication required'});
  const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!;
  const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false}});
  const {data:user,error:authError}=await caller.auth.getUser();
  if(authError||!user.user)return reply(401,{error:'Invalid session'});
  const {data:role,error:roleError}=await caller.rpc('account_role');
  if(roleError||role!=='admin')return reply(403,{error:'Administrator only'});
  const {target_id,reason}=await req.json();
  if(typeof target_id!=='string'||!/^[0-9a-f-]{36}$/i.test(target_id))return reply(400,{error:'Invalid user'});
  const {error}=await caller.rpc('admin_action',{target_id,operation:'reject',explanation:String(reason||'').slice(0,500)});
  if(error)return reply(400,{error:error.message});
  const admin=createClient(url,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false}});
  const {error:deleted}=await admin.auth.admin.deleteUser(target_id);
  if(deleted)return reply(500,{error:'Access revoked, deletion not completed; retry rejection. '+deleted.message});
  return reply(200,{deleted:true});
 }catch{return reply(500,{error:'Registration rejection failed'});}
});
