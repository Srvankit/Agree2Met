import {createFileRoute} from '@tanstack/react-router';
import {Wizard} from '@/pages/Wizard';
import {pageHead} from '@/lib/page-head';
export const Route=createFileRoute('/app/new')({
  validateSearch:(search:Record<string,unknown>):{edit?:string;categoryId?:string}=>{
    const out:{edit?:string;categoryId?:string}={};
    if(typeof search['edit']==='string') out.edit=search['edit'];
    if(typeof search['categoryId']==='string') out.categoryId=search['categoryId'];
    return out;
  },
  head:()=>pageHead('Create Agreement','Draft a clear agreement with parties, clauses and milestones.',{noindex:true}),
  component:Page,
});
function Page(){const {edit,categoryId}=Route.useSearch();return <Wizard edit={edit} categoryId={categoryId}/>;}
