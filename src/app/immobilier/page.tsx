"use client";
import {useEffect,useMemo,useState,useRef,useCallback} from "react";
import Shell from "@/components/Shell";
import Link from "next/link";
import {supabaseBrowser} from "@/lib/supabase";
const tabs=[["projects","Projets & lots"],["partners","Partenaires"],["mandates","Mandats"],["partnerships","Partenariats"],["agencies","Inter-agences"]] as const;
type Tab=typeof tabs[number][0];
const tables:Record<Tab,string>={projects:"real_estate_projects",partners:"real_estate_partners",mandates:"real_estate_mandates",partnerships:"real_estate_partnerships",agencies:"real_estate_interagency_agreements"};
const labels:Record<Tab,string>={projects:"un projet",partners:"un partenaire",mandates:"un mandat",partnerships:"un partenariat",agencies:"un accord"};
const types:Record<string,string>={proprietaire:"Propriétaire",agence:"Agence immobilière",investisseur:"Investisseur",promoteur:"Promoteur",autre:"Autre"};
const money=(v:any)=>Number(v||0).toLocaleString("fr-FR")+" FCFA";
const opt=(v:any)=>String(v??"").trim()||null;
const today=()=>new Date().toISOString().slice(0,10);
export default function Page(){
 const sb=useMemo(()=>supabaseBrowser(),[]),[tab,setTab]=useState<Tab>("projects"),[mode,setMode]=useState<Tab|null>(null),[f,setF]=useState<Record<string,string>>({}),[role,setRole]=useState(""),[loading,setLoading]=useState(true),[saving,setSaving]=useState(false),[error,setError]=useState(""),[formError,setFormError]=useState(""),[msg,setMsg]=useState(""),[search,setSearch]=useState("");
 const [rows,setRows]=useState<Record<Tab,any[]>>({projects:[],partners:[],mandates:[],partnerships:[],agencies:[]}),[units,setUnits]=useState<any[]>([]),[subs,setSubs]=useState<any[]>([]);
 const locked=useRef(false),requestId=useRef(0);
 const load=useCallback(async()=>{
  const rid=++requestId.current;setLoading(true);setError("");
  try{
   if(!sb)throw new Error("Connexion Supabase indisponible.");
   const {data:user,error:authError}=await sb.auth.getUser();
   if(authError||!user.user)throw new Error("Session indisponible. Veuillez vous reconnecter.");
   const profile=await sb.from("profiles").select("role").eq("id",user.user.id).single();
   if(profile.error)throw profile.error;
   const result=await Promise.all([sb.from(tables.projects).select("id,name,reference,location,total_area,servicing_status,description").order("created_at",{ascending:false}),sb.from(tables.partners).select("id,name,partner_type,phone,email,address,notes,active").order("name"),sb.from(tables.mandates).select("id,partner_id,project_id,mandate_type,property_description,land_reference,asking_price,minimum_price,commission_type,commission_value,starts_on,expires_on,status").order("created_at",{ascending:false}),sb.from(tables.partnerships).select("id,partner_id,project_id,partnership_type,karmeo_contribution,partner_contribution,revenue_share_karmeo,revenue_share_partner,starts_on,ends_on,status,notes").order("created_at",{ascending:false}),sb.from(tables.agencies).select("id,partner_id,project_id,role,global_commission_rate,karmeo_share_rate,partner_share_rate,starts_on,ends_on,status,notes").order("created_at",{ascending:false}),sb.from("real_estate_units").select("id,project_id,status"),sb.from("real_estate_subscription_balances").select("unit_id,total_paid,remaining_due")]);
   if(rid!==requestId.current)return;
   setRole(profile.data?.role||"");
   const fail=result.find(r=>r.error);if(fail?.error)throw fail.error;
   setRows({projects:result[0].data||[],partners:result[1].data||[],mandates:result[2].data||[],partnerships:result[3].data||[],agencies:result[4].data||[]});setUnits(result[5].data||[]);setSubs(result[6].data||[]);
  }catch(e:any){if(rid===requestId.current)setError(e?.message||"Chargement impossible.");}
  finally{if(rid===requestId.current)setLoading(false);}
 },[sb]);
 useEffect(()=>{void load();return()=>{requestId.current++}},[load]);
 const manager=["admin","direction"].includes(role),canCreate=(t:Tab)=>t==="projects"?["admin","direction","commercial","finance"].includes(role):t==="partners"||t==="mandates"?manager||role==="commercial":manager;
 const partnerNames=useMemo(()=>new Map(rows.partners.map(x=>[x.id,x.name])),[rows.partners]),projectNames=useMemo(()=>new Map(rows.projects.map(x=>[x.id,x.name])),[rows.projects]);
 const projectStats=useMemo(()=>{const map=new Map<string,{lots:number;available:number;paid:number}>(),unitProject=new Map<string,string>();for(const u of units){unitProject.set(u.id,u.project_id);const s=map.get(u.project_id)||{lots:0,available:0,paid:0};s.lots++;if(u.status==="disponible")s.available++;map.set(u.project_id,s);}for(const b of subs){const p=unitProject.get(b.unit_id),s=p?map.get(p):undefined;if(s)s.paid+=Number(b.total_paid||0);}return map;},[units,subs]);
 function open(t:Tab){setFormError("");setMsg("");setMode(t);setF({servicing_status:"non_viabilise",partner_type:"proprietaire",mandate_type:"simple",commission_type:"percent",starts_on:today(),partnership_type:"commercialisation",role:"partenaire",karmeo_share_rate:"50",partner_share_rate:"50"});}
 function field(k:string,v:string){setF(old=>({...old,[k]:v}));}
 async function save(e:React.FormEvent){e.preventDefault();if(!sb||!mode||locked.current||!canCreate(mode))return;locked.current=true;setSaving(true);setFormError("");setMsg("");
  try{
   let data:Record<string,any>;
   const number=(key:string,required=false)=>{const raw=f[key]?.trim();if(required&&!raw)throw new Error("Montant obligatoire.");const n=Number(raw||0);if(!Number.isFinite(n)||n<0)throw new Error("Montant ou pourcentage invalide.");return n;};
   const required=(key:string,label:string)=>{const s=opt(f[key]);if(!s)throw new Error(label+" obligatoire.");return s;};
   const range=(key:string)=>{const n=number(key);if(n>100)throw new Error("Pourcentage maximal : 100 %.");return n;};
   const dateEnd=mode==="mandates"?f.expires_on:f.ends_on;if(dateEnd&&f.starts_on&&dateEnd<f.starts_on)throw new Error("La date de fin doit être postérieure ou égale au début.");
   if(mode==="projects")data={name:required("name","Nom"),reference:opt(f.reference),location:opt(f.location),total_area:f.total_area?number("total_area"):null,servicing_status:f.servicing_status,description:opt(f.description)};
   else if(mode==="partners")data={name:required("name","Nom"),partner_type:f.partner_type,phone:opt(f.phone),email:opt(f.email),address:opt(f.address),notes:opt(f.notes)};
   else{
    const base={partner_id:required("partner_id","Partenaire"),project_id:opt(f.project_id),starts_on:f.starts_on||today(),status:"brouillon"};
    if(mode==="mandates"){const asking=number("asking_price",true),minimum=f.minimum_price?number("minimum_price"):null;if(minimum!==null&&minimum>asking)throw new Error("Le prix minimum ne peut pas dépasser le prix demandé.");data={...base,mandate_type:f.mandate_type,property_description:required("property_description","Description du bien"),land_reference:opt(f.land_reference),asking_price:asking,minimum_price:minimum,commission_type:f.commission_type,commission_value:f.commission_type==="percent"?range("commission_value"):number("commission_value"),expires_on:opt(f.expires_on)};}
    else if(mode==="partnerships"){const k=range("revenue_share_karmeo"),p=range("revenue_share_partner");if(k+p>100)throw new Error("Le partage des revenus ne peut pas dépasser 100 %.");data={...base,partnership_type:required("partnership_type","Type"),karmeo_contribution:opt(f.karmeo_contribution),partner_contribution:opt(f.partner_contribution),revenue_share_karmeo:k,revenue_share_partner:p,ends_on:opt(f.ends_on),notes:opt(f.notes)};}
    else{const k=range("karmeo_share_rate"),p=range("partner_share_rate");if(Math.abs(k+p-100)>0.000001)throw new Error("La répartition inter-agences doit totaliser 100 %.");data={...base,role:required("role","Rôle"),global_commission_rate:range("global_commission_rate"),karmeo_share_rate:k,partner_share_rate:p,ends_on:opt(f.ends_on),notes:opt(f.notes)};}
   }
   const result=await sb.from(tables[mode]).insert(data);if(result.error)throw result.error;
   setTab(mode);setMode(null);setF({});setSearch("");setMsg("Enregistrement réussi.");await load();
  }catch(e:any){setFormError(e?.message||"Enregistrement impossible.");}finally{locked.current=false;setSaving(false);}
 }
 const shown=rows[tab].filter(x=>!search.trim()||[x.name,x.reference,x.location,x.phone,x.email,x.property_description,x.land_reference,x.status,x.partnership_type,x.role,partnerNames.get(x.partner_id),projectNames.get(x.project_id)].join(" ").toLocaleLowerCase("fr").includes(search.trim().toLocaleLowerCase("fr")));
 const input=(key:string,label:string,type="text",required=false,min?:number,max?:number)=><label key={key}>{label}<input type={type} required={required} min={min} max={max} step={type==="number"?"any":undefined} value={f[key]||""} onChange={e=>field(key,e.target.value)}/></label>;
 const select=(key:string,label:string,options:[string,string][],required=false)=><label key={key}>{label}<select required={required} value={f[key]||""} onChange={e=>field(key,e.target.value)}>{options.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label>;
 const area=(key:string,label:string,required=false)=><label key={key}>{label}<textarea required={required} value={f[key]||""} onChange={e=>field(key,e.target.value)}/></label>;
 return <Shell title="Immobilier">
 <section className="crmHero"><div><span className="dashBadge">PATRIMOINE & PROMOTION</span><h2>Pilotage immobilier</h2><p>Projets, propriétaires, mandats et collaborations professionnelles.</p></div><Link className="btn" href="/immobilier/acquisitions">Acquisitions & patrimoine →</Link></section>
 <section className="crmStats">{tabs.map(([t,l])=><article key={t}><span>{l}</span><strong>{loading||error?"—":rows[t].length}</strong></article>)}</section>
 <nav aria-label="Sections immobilières" style={{display:"flex",gap:8,flexWrap:"wrap",marginBottom:16}}>{tabs.map(([t,l])=><button type="button" key={t} aria-pressed={tab===t} className={tab===t?"btn goldBtn":"btn"} onClick={()=>{setTab(t);setSearch("");setMsg("");}}>{l}</button>)}</nav>
 {error?<section className="crmEmpty"><p role="alert">{error}</p><button className="btn" onClick={()=>void load()}>Réessayer</button></section>:loading?<p role="status">Chargement du module immobilier…</p>:<section className="crmEmpty" style={{textAlign:"left"}}><div style={{display:"flex",gap:12,flexWrap:"wrap",alignItems:"center",justifyContent:"space-between"}}><h3>{tabs.find(x=>x[0]===tab)?.[1]}</h3>{canCreate(tab)&&<button className="btn goldBtn" onClick={()=>open(tab)}>+ Ajouter {labels[tab]}</button>}</div>
 {msg&&<p className="notice" role="status">{msg}</p>}
 {tab!=="projects"&&tab!=="partners"&&!rows.partners.some(x=>x.active)&&<p>Aucun partenaire actif. <button className="miniBtn" onClick={()=>setTab("partners")}>Ouvrir les partenaires</button></p>}
 <label>Rechercher<input type="search" value={search} placeholder="Nom, référence, statut…" onChange={e=>setSearch(e.target.value)}/></label>
 {!shown.length?<p>Aucun enregistrement correspondant.</p>:shown.map(x=><article className="prospectCard" key={x.id} style={{marginTop:12}}>
 {tab==="projects"?<><strong>{x.reference||"PROJET"} · {x.name}</strong><small>{x.location||"Localisation non renseignée"} · {Number(x.total_area||0).toLocaleString("fr-FR")} m² · {x.servicing_status.replaceAll("_"," ")}</small><small>{projectStats.get(x.id)?.lots||0} lot(s) · {projectStats.get(x.id)?.available||0} disponible(s) · Encaissé {money(projectStats.get(x.id)?.paid)}</small><Link className="miniBtn" href={"/immobilier/"+x.id}>Ouvrir le projet</Link></>:tab==="partners"?<><strong>{x.name} · {types[x.partner_type]||x.partner_type}</strong><small>{[x.phone,x.email,x.address].filter(Boolean).join(" · ")||"Coordonnées non renseignées"}</small><small>{x.active?"Actif":"Inactif"} · {rows.mandates.filter(m=>m.partner_id===x.id).length} mandat(s)</small>{x.notes&&<p>{x.notes}</p>}{canCreate("mandates")&&x.active&&<button className="miniBtn" onClick={()=>{open("mandates");setF(old=>({...old,partner_id:x.id}));}}>Créer un mandat</button>}</>:<><strong>{partnerNames.get(x.partner_id)||"Partenaire indisponible"} · {x.status}</strong><small>{projectNames.get(x.project_id)||"Hors projet"} · Début : {x.starts_on||"—"} · Fin : {x.expires_on||x.ends_on||"—"}</small>{tab==="mandates"?<><p>{x.property_description}</p><small>{x.mandate_type} · {money(x.asking_price)} · Commission {x.commission_type==="percent"?x.commission_value+" %":money(x.commission_value)}</small></>:tab==="partnerships"?<><p>{x.partnership_type}</p><small>Part KARMEO {x.revenue_share_karmeo}% · Part partenaire {x.revenue_share_partner}%</small></>:<><p>{x.role} · Commission globale {x.global_commission_rate}%</p><small>KARMEO {x.karmeo_share_rate}% · Partenaire {x.partner_share_rate}%</small></>}</>}
 </article>)}</section>}
 {mode&&<div className="modal"><form className="modalCard premiumModal" onSubmit={save}><div className="modalTop"><h2>Ajouter {labels[mode]}</h2><button type="button" disabled={saving} onClick={()=>{if(!locked.current)setMode(null)}} aria-label="Fermer">×</button></div>
 {mode==="projects"?<>{input("name","Nom","text",true)}{input("reference","Référence")}{input("location","Localisation")}{input("total_area","Superficie (m²)","number",false,0)}{select("servicing_status","Viabilisation",[["non_viabilise","Non viabilisé"],["en_viabilisation","En viabilisation"],["viabilise","Viabilisé"]])}{area("description","Description")}</>:mode==="partners"?<>{input("name","Nom / Raison sociale","text",true)}{select("partner_type","Type de partenaire",Object.entries(types),true)}{input("phone","Téléphone","tel")}{input("email","Email","email")}{input("address","Adresse")}{area("notes","Observations")}</>:<>
 {select("partner_id","Partenaire",[["","Sélectionner"],...rows.partners.filter(x=>x.active).map(x=>[x.id,x.name] as [string,string])],true)}{select("project_id","Projet (facultatif)",[["","Hors projet"],...rows.projects.map(x=>[x.id,x.name] as [string,string])])}
 {mode==="mandates"?<>{select("mandate_type","Type de mandat",[["simple","Simple"],["exclusif","Exclusif"]])}{area("property_description","Description du bien",true)}{input("land_reference","Référence foncière")}{input("asking_price","Prix demandé (FCFA)","number",true,0)}{input("minimum_price","Prix minimum (FCFA)","number",false,0)}{select("commission_type","Mode de commission",[["percent","Pourcentage"],["fixed","Montant fixe"]])}{input("commission_value",f.commission_type==="percent"?"Commission (%)":"Commission (FCFA)","number",true,0,f.commission_type==="percent"?100:undefined)}</>:mode==="partnerships"?<>{input("partnership_type","Nature du partenariat","text",true)}{area("karmeo_contribution","Apport KARMEO")}{area("partner_contribution","Apport du partenaire")}{input("revenue_share_karmeo","Part KARMEO (%)","number",true,0,100)}{input("revenue_share_partner","Part partenaire (%)","number",true,0,100)}</>:<>{input("role","Rôle du partenaire","text",true)}{input("global_commission_rate","Commission globale (%)","number",true,0,100)}{input("karmeo_share_rate","Part KARMEO (%)","number",true,0,100)}{input("partner_share_rate","Part partenaire (%)","number",true,0,100)}</>}
 {input("starts_on","Date de début","date",true)}{input(mode==="mandates"?"expires_on":"ends_on","Date de fin","date")}{mode!=="mandates"&&area("notes","Observations")}<small>Le dossier est enregistré en brouillon ; aucune commission n'est comptabilisée automatiquement.</small></>}
 {formError&&<p role="alert" className="notice">{formError}</p>}<button className="btn goldBtn" disabled={saving}>{saving?"Enregistrement…":"Enregistrer"}</button></form></div>}
 </Shell>;
}
