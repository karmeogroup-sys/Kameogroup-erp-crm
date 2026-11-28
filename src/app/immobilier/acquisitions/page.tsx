"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import Shell from "@/components/Shell";
import {supabaseBrowser} from "@/lib/supabase";
import {acquisitionBalance,canIssueFullPaymentCertificate} from "@/lib/immobilier-finance";

type Acquisition={id:string;asset_id:string;seller_name:string;contract_price:number;status:string;created_at:string};
type Asset={id:string;code:string;designation:string;purpose:string;location:string;serviced:boolean};
type Payment={id:string;acquisition_id:string;amount:number;status:string;payment_date:string;receipt_number:string|null;external_reference:string;payment_method:string|null};
type Installment={id:string;acquisition_id:string;amount:number;due_date:string;installment_no:number;allocated_paid:number;remaining_due:number;payment_status:string;days_overdue:number};
const money=(n:number)=>n.toLocaleString("fr-FR")+" FCFA";
const methods:Record<string,string>={cash:"Espèces",bank_transfer:"Virement bancaire",cheque:"Chèque",wave:"Wave",orange_money:"Orange Money",mtn_momo:"MTN MoMo",other:"Autre"};
const today=()=>new Date().toISOString().slice(0,10);
const scheduleLabels:Record<string,string>={payee:"Payée",en_retard:"En retard",partielle:"Partielle",exigible:"Exigible aujourd’hui",a_venir:"À venir",annulee:"Annulée"};

export default function AcquisitionsPage(){
 const sb=useMemo(()=>supabaseBrowser(),[]);
 const [acquisitions,setAcquisitions]=useState<Acquisition[]>([]);
 const [assets,setAssets]=useState<Asset[]>([]);
 const [payments,setPayments]=useState<Payment[]>([]);
 const [installments,setInstallments]=useState<Installment[]>([]);
 const [error,setError]=useState("");
 const [dataError,setDataError]=useState("");
 const [loading,setLoading]=useState(true);
 const [form,setForm]=useState({code:"",designation:"",purpose:"revente",location:"",seller:"",price:"",area:"",serviced:false});
 const [saving,setSaving]=useState(false);
 const [active,setActive]=useState<string|null>(null);
 const [entry,setEntry]=useState({kind:"versement",amount:"",date:today(),reference:"",method:"cash"});const [success,setSuccess]=useState("");const [expanded,setExpanded]=useState<Record<string,boolean>>({});const lock=useRef(false);const request=useRef<{key:string;id:string}|null>(null);
 const load=useCallback(async()=>{setLoading(true);setDataError("");try{if(!sb)throw new Error("Configuration Supabase indisponible.");const results=await Promise.all([
 sb.from("re_acquisitions").select("id,asset_id,seller_name,contract_price,status,created_at").order("created_at",{ascending:false}),
 sb.from("re_acquisition_assets").select("id,code,designation,purpose,location,serviced"),
 sb.from("re_acquisition_payments").select("id,acquisition_id,amount,status,payment_date,receipt_number,external_reference,payment_method").order("payment_date",{ascending:false}).order("id"),
 sb.from("re_acquisition_schedule_status").select("id,acquisition_id,amount,due_date,installment_no,allocated_paid,remaining_due,payment_status,days_overdue").order("due_date").order("installment_no")
 ]);const failure=results.find(r=>r.error);if(failure?.error)throw failure.error;if(results.some(r=>(r.data||[]).length>=1000))throw new Error("Volume maximal atteint : pagination nécessaire avant tout nouveau versement.");setAcquisitions(results[0].data||[]);setAssets(results[1].data||[]);setPayments(results[2].data||[]);setInstallments(results[3].data||[]);}catch(e:any){setDataError("Données indisponibles : "+(e?.message||"Réessayez."));}finally{setLoading(false);}},[sb]);
 useEffect(()=>{void load()},[load]);
 function openEntry(id:string,kind:string){if(lock.current)return;setActive(id);setError("");setSuccess("");setEntry({kind,amount:"",date:today(),reference:"",method:"cash"});}
 async function submitEntry(e:React.FormEvent){e.preventDefault();if(!sb||!active||lock.current||loading||dataError)return;setError("");setSuccess("");const amount=Number(entry.amount),a=acquisitions.find(x=>x.id===active);if(!a||a.status!=="en_cours"){setError("Acquisition indisponible ou soldée.");return;}if(!Number.isSafeInteger(amount)||amount<=0){setError("Montant FCFA invalide.");return;}if(entry.kind==="versement"){const remaining=Number(a.contract_price)-payments.filter(p=>p.acquisition_id===a.id&&p.status==="confirme").reduce((s,p)=>s+Number(p.amount),0);if(amount>remaining){setError("Versement supérieur au solde restant : "+money(remaining));return;}if(!entry.date||entry.date>today()){setError("Date de versement invalide ou future.");return;}if(entry.method!=="cash"&&entry.reference.trim().length<3){setError("Référence du justificatif obligatoire.");return;}if(!window.confirm("Confirmer un versement de "+money(amount)+" déjà effectué ? Le journal de trésorerie sera mis à jour automatiquement."))return;}
 lock.current=true;setSaving(true);try{const key=JSON.stringify([active,amount,entry.date,entry.method,entry.reference.trim()]);if(entry.kind==="versement"&&request.current?.key!==key)request.current={key,id:crypto.randomUUID()};const result=entry.kind==="echeance"?await sb.rpc("re_add_installment",{p_acquisition_id:active,p_due_date:entry.date,p_amount:amount}):await sb.rpc("re_record_acquisition_payment_v2",{p_acquisition_id:active,p_amount:amount,p_payment_date:entry.date,p_method:entry.method,p_reference:entry.reference.trim(),p_request_id:request.current!.id});if(result.error)throw result.error;request.current=null;setActive(null);setSuccess(entry.kind==="versement"?"Versement confirmé. Reçu et écriture de trésorerie enregistrés.":"Échéance ajoutée.");await load();}catch(e:any){setError(e?.message||"Enregistrement impossible. Vérifiez l'historique avant de réessayer.");}finally{lock.current=false;setSaving(false);}}
 async function createAcquisition(e:React.FormEvent){e.preventDefault();if(!sb||lock.current||loading)return;lock.current=true;setSaving(true);setError("");setSuccess("");try{const {error:err}=await sb.rpc("re_create_acquisition",{p_code:form.code.trim(),p_designation:form.designation.trim(),p_purpose:form.purpose,p_location:form.location.trim(),p_serviced:form.serviced,p_seller_name:form.seller.trim(),p_price:Number(form.price),p_area:form.area?Number(form.area):null,p_supplier_id:null});if(err)throw err;setForm({code:"",designation:"",purpose:"revente",location:"",seller:"",price:"",area:"",serviced:false});setSuccess("Acquisition enregistrée.");await load();}catch(e:any){setError(e?.message||"Création impossible.");}finally{lock.current=false;setSaving(false);}}
 const escapeHtml=(value:unknown)=>String(value??"").replace(/[&<>"']/g,ch=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]||ch));
 function printDocument(a:Acquisition,payment?:Payment){
  const asset=assets.find(x=>x.id===a.asset_id),confirmed=payments.filter(x=>x.acquisition_id===a.id&&x.status==="confirme");
  const totalPaid=confirmed.reduce((s,x)=>s+Number(x.amount),0);
  if(payment&&(!payment.receipt_number||payment.status!=="confirme")){setError("Reçu indisponible : versement non confirmé.");return;}
  if(!payment&&!(function(){try{return canIssueFullPaymentCertificate(a.contract_price,confirmed,a.status);}catch{return false;}})()){setError("Attestation indisponible : acquisition non soldée.");return;}
  const w=window.open("","_blank");
  if(!w){setError("Autorisez les fenêtres contextuelles pour imprimer.");return;}
  const title=payment?"REÇU DE VERSEMENT":"ATTESTATION DE PAIEMENT INTÉGRAL";
  const lines: Array<[string, string | undefined | null]>=[
   ["Référence du bien",asset?.code],["Désignation",asset?.designation],["Localisation",asset?.location],
   ["Vendeur",a.seller_name],["Prix contractuel",money(Number(a.contract_price))],
   ["Total des versements confirmés",money(totalPaid)],["Solde restant",money(Math.max(0,Number(a.contract_price)-totalPaid))]
  ];
  if(payment){lines.push(["N° de reçu",payment.receipt_number],["Date du versement",payment.payment_date],["Montant versé",money(Number(payment.amount))],["Mode de paiement",methods[payment.payment_method||""]||"Non renseigné"],["Référence de transaction",payment.external_reference]);}
  const rows=lines.map(([label,value])=>"<tr><th>"+escapeHtml(label)+"</th><td>"+escapeHtml(value)+"</td></tr>").join("");
  const note=payment?"Justificatif interne du versement confirmé.":"Atteste uniquement du règlement intégral du prix contractuel enregistré. Ne constitue ni un titre foncier ni un acte de transfert de propriété.";
  w.document.write('<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>'+escapeHtml(title)+'</title><style>@page{size:A4 portrait;margin:18mm}body{font:14px Arial,sans-serif;color:#203044}h1{color:#a47a2e}table{width:100%;border-collapse:collapse;margin:24px 0}td,th{padding:12px;border-bottom:1px solid #ddd;text-align:left}th{width:42%}.foot{margin-top:40px}</style></head><body><h1>KARMEO GROUP</h1><p>L’art de réaliser vos rêves</p><h2>'+escapeHtml(title)+'</h2><table>'+rows+'</table><p>'+escapeHtml(note)+'</p><p class="foot">Établi le '+escapeHtml(new Date().toLocaleDateString("fr-FR"))+'<br><br>Visa / signature autorisée : _____________________</p></body></html>');
  w.document.close();w.focus();w.print();
 }
 const paid=(id:string)=>payments.filter(p=>p.acquisition_id===id&&p.status==="confirme").reduce((s,p)=>s+Number(p.amount),0);
 const total=acquisitions.reduce((s,a)=>s+Number(a.contract_price),0);
 const inconsistent=acquisitions.some(a=>{try{acquisitionBalance(a.contract_price,payments.filter(p=>p.acquisition_id===a.id));return false;}catch{return true;}});
 const remaining=inconsistent?null:acquisitions.reduce((s,a)=>s+acquisitionBalance(a.contract_price,payments.filter(p=>p.acquisition_id===a.id)),0);
 return <Shell title="Acquisitions immobilières">
  <section className="crmHero"><div><span className="dashBadge">IMMOBILIER · ACQUISITIONS</span><h2>Acquisitions & patrimoine</h2><p>Terrains viabilisés ou non, acquisitions pour revente et patrimoine conservé.</p></div><Link className="miniBtn" href="/immobilier">← Immobilier</Link></section>
  {inconsistent&&<p role="alert">Anomalie de rapprochement : au moins une acquisition présente des montants incohérents. Vérification financière requise.</p>}
  {error&&!active&&<p role="alert" style={{color:"#b42318",padding:12}}>{error}</p>}{success&&<p role="status" style={{color:"#16845b"}}>{success}</p>}
  <section className="crmStats"><article><span>Dossiers</span><strong>{acquisitions.length}</strong></article><article><span>Engagements contractuels</span><strong>{money(total)}</strong></article><article><span>Restant à payer</span><strong>{remaining===null?"À vérifier":money(remaining)}</strong></article><article><span>Versements confirmés</span><strong>{remaining===null?"À vérifier":money(total-remaining)}</strong></article></section>
  {loading?<p>Chargement des acquisitions…</p>:dataError?<section className="crmEmpty"><strong>Chargement impossible</strong><p role="alert">{dataError}</p><button className="btn" onClick={()=>void load()}>Réessayer</button></section>:
  <section className="crmEmpty" style={{textAlign:"left"}}><h3>Dossiers d'acquisition</h3>
  {!acquisitions.length?<p>Aucune acquisition enregistrée.</p>:acquisitions.map(a=>{
   const asset=assets.find(x=>x.id===a.asset_id),p=paid(a.id),balance=Number(a.contract_price)-p,schedule=installments.filter(i=>i.acquisition_id===a.id),next=schedule.find(i=>i.payment_status!=="annulee"&&Number(i.remaining_due)>0),overdue=schedule.filter(i=>i.payment_status==="en_retard").reduce((sum,i)=>sum+Number(i.remaining_due),0),dueNow=schedule.filter(i=>i.payment_status!=="annulee"&&i.due_date<=today()).reduce((sum,i)=>sum+Number(i.remaining_due),0),scheduled=schedule.reduce((sum,i)=>sum+Number(i.amount),0);
   return <article className="prospectCard" key={a.id} style={{marginTop:12}}>
    <strong>{asset?.code||"Sans référence"} · {asset?.designation||"Bien immobilier"}</strong>
    <p>Vendeur : {a.seller_name} · {asset?.purpose==="patrimoine"?"Patrimoine":"Revente"} · {asset?.serviced?"Viabilisé":"Non viabilisé"}</p>
    <small>{asset?.location||"Localisation non renseignée"} · {a.status}</small>
    <p>Prix : {money(Number(a.contract_price))} · Versé : {money(p)} · <b>Solde : {money(balance)}</b></p>
    <div style={{marginTop:10}}><small>Échéances planifiées : {money(scheduled)} / {money(Number(a.contract_price))}</small>{a.status==="en_cours"&&<p>Montant non planifié : {money(Math.max(0,Number(a.contract_price)-scheduled))}</p>}{next&&<p>Prochaine échéance non soldée : {next.due_date} · {money(Number(next.remaining_due))}</p>}{dueNow>0&&<p>Exigible aujourd’hui (retards inclus) : {money(dueNow)}</p>}{overdue>0&&<p role="status" style={{color:"#b42318",fontWeight:600}}>En retard : {money(overdue)}</p>}<button type="button" className="miniBtn" aria-expanded={!!expanded[a.id]} onClick={()=>setExpanded(x=>({...x,[a.id]:!x[a.id]}))}>{expanded[a.id]?"Masquer":"Afficher"} l’échéancier ({schedule.length})</button>{expanded[a.id]&&<section style={{marginTop:10}}><p>Les versements confirmés sont imputés par ordre de date d’échéance, y compris les acomptes déjà versés. Suivi indicatif des échéances contractuelles saisies.</p>{schedule.length===0?<p>Aucune échéance planifiée. Utilisez + Échéance pour enregistrer les dates et montants convenus.</p>:schedule.map(i=><div key={i.id} style={{borderTop:"1px solid #ddd",padding:"10px 0"}}><strong>Échéance {i.installment_no} · {i.due_date}</strong><p style={{color:i.payment_status==="en_retard"?"#b42318":i.payment_status==="payee"?"#16845b":undefined}}>{scheduleLabels[i.payment_status]||i.payment_status}{Number(i.days_overdue)>0?" · "+i.days_overdue+" jour(s) de retard":""}</p><small>Prévu : {money(Number(i.amount))} · Imputé : {money(Number(i.allocated_paid))} · Reste : {money(Number(i.remaining_due))}</small></div>)}</section>}</div><div style={{background:"#e5e7eb",height:10,borderRadius:6,overflow:"hidden",margin:"10px 0"}}><div style={{width:Math.min(100,Math.max(0,p/Number(a.contract_price)*100))+"%",height:"100%",background:"#16845b"}}/></div><small>{(p/Number(a.contract_price)*100).toFixed(1)} % réglé</small>
    {payments.filter(x=>x.acquisition_id===a.id&&x.status==="confirme"&&x.receipt_number).map(x=><button key={x.id} type="button" className="miniBtn" style={{marginRight:8,marginTop:8}} onClick={()=>printDocument(a,x)}>{x.payment_date} · {money(Number(x.amount))} · {methods[x.payment_method||""]||"Mode non renseigné"} · Reçu</button>)}
    {(()=>{try{return canIssueFullPaymentCertificate(a.contract_price,payments.filter(x=>x.acquisition_id===a.id),a.status);}catch{return false;}})()&&<button type="button" className="miniBtn" onClick={()=>printDocument(a)}>Attestation de paiement intégral</button>}
    {a.status==="en_cours"&&balance>0&&<div style={{marginTop:12,display:"flex",gap:8,flexWrap:"wrap"}}><button className="btn goldBtn" disabled={saving} onClick={()=>openEntry(a.id,"versement")}>+ Nouveau versement</button><button className="miniBtn" disabled={saving} onClick={()=>openEntry(a.id,"echeance")}>+ Échéance</button></div>}
    {active===a.id&&<form onSubmit={submitEntry} style={{display:"grid",gap:8,maxWidth:480,marginTop:12}}><h3>{entry.kind==="versement"?"Enregistrer un versement effectué":"Ajouter une échéance"}</h3><p>Solde actuel : {money(balance)}</p><label>Montant FCFA<input required type="number" min="1" max={entry.kind==="versement"?balance:Math.max(0,Number(a.contract_price)-scheduled)} step="1" value={entry.amount} onChange={e=>setEntry({...entry,amount:e.target.value})}/></label>{entry.kind==="versement"&&<small>Solde après versement : {money(Math.max(0,balance-Number(entry.amount||0)))}</small>}<label>Date<input required type="date" max={entry.kind==="versement"?today():undefined} value={entry.date} onChange={e=>setEntry({...entry,date:e.target.value})}/></label>{entry.kind==="versement"&&<><label>Mode de paiement<select value={entry.method} onChange={e=>setEntry({...entry,method:e.target.value})}>{Object.entries(methods).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>Référence du justificatif {entry.method==="cash"?"(facultative — générée automatiquement si vide)":"(obligatoire)"}<input required={entry.method!=="cash"} minLength={3} maxLength={150} value={entry.reference} onChange={e=>setEntry({...entry,reference:e.target.value})}/></label></>}{error&&<p role="alert" style={{color:"#b42318"}}>{error}</p>}<button className="btn goldBtn" disabled={saving}>{saving?"Enregistrement…":entry.kind==="versement"?"Confirmer le versement":"Ajouter l’échéance"}</button><button type="button" className="miniBtn" disabled={saving} onClick={()=>{setActive(null);setError("");}}>Fermer</button></form>}
   </article>;
  })}</section>}
  {!loading&&!dataError&&<section className="crmEmpty" style={{textAlign:"left"}}><h3>Nouvelle acquisition</h3><form onSubmit={createAcquisition} style={{display:"grid",gap:12,maxWidth:650}}>
  <label>Référence du bien<input required minLength={2} value={form.code} onChange={e=>setForm({...form,code:e.target.value})}/></label>
  <label>Désignation<input required minLength={2} value={form.designation} onChange={e=>setForm({...form,designation:e.target.value})}/></label>
  <label>Destination<select value={form.purpose} onChange={e=>setForm({...form,purpose:e.target.value})}><option value="revente">Revente</option><option value="patrimoine">Patrimoine</option></select></label>
  <label>Localisation<input value={form.location} onChange={e=>setForm({...form,location:e.target.value})}/></label>
  <label>Vendeur<input required minLength={2} value={form.seller} onChange={e=>setForm({...form,seller:e.target.value})}/></label>
  <label>Prix contractuel (FCFA)<input required type="number" min="1" step="1" value={form.price} onChange={e=>setForm({...form,price:e.target.value})}/></label>
  <label>Superficie (m²)<input type="number" min="0.01" step="0.01" value={form.area} onChange={e=>setForm({...form,area:e.target.value})}/></label>
  <label><input type="checkbox" checked={form.serviced} onChange={e=>setForm({...form,serviced:e.target.checked})}/> Terrain viabilisé</label>
  <button className="btn goldBtn" disabled={saving}>{saving?"Enregistrement…":"Créer l'acquisition"}</button>
 </form></section>}
  <section className="crmEmpty" style={{textAlign:"left"}}><strong>Sécurité documentaire</strong><p>Les reçus ne sont délivrés qu'après confirmation du paiement. L'attestation de paiement intégral exige un solde nul. La cession foncière nécessite une validation juridique distincte.</p></section>
 </Shell>;
}
