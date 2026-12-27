import {createFileRoute} from '@tanstack/react-router';
import {Signing} from '@/pages/Signing';
import {pageHead} from '@/lib/page-head';
export const Route=createFileRoute('/sign/$token')({
  head:()=>{
    const h=pageHead('Electronic signing','Review and sign an agreement with Agree2Met.',{publicSocial:false});
    return {...h,meta:[...(h.meta||[]),{name:'robots',content:'noindex, nofollow'}]};
  },
  component:Page,
});
function Page(){const {token}=Route.useParams();return <Signing token={token}/>;}
