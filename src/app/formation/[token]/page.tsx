import { redirect, notFound } from "next/navigation";
export default async function FormationAccess({params}:{params:Promise<{token:string}>}){
 const {token}=await params;
 if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(token))notFound();
 redirect("/academy/access/"+token);
}
