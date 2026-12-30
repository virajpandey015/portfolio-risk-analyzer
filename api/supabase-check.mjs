// TEMPORARY: proves @supabase/ssr runs on Vercel. Delete this file once a preview has returned ok:true.
import {createServerClient} from '@supabase/ssr';
export default async function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 if(process.env.VERCEL_ENV!=='preview')return res.status(404).end();
 // Placeholder address and key: with no session cookie, getUser() answers without any network call.
 const client=createServerClient('https://example.invalid','placeholder',{cookies:{getAll:()=>[],setAll(){}}});
 const {data,error}=await client.auth.getUser();
 return res.status(200).json({ok:data.user===null&&error?.name==='AuthSessionMissingError',node:process.version});
}
