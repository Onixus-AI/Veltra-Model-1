import {redirect} from 'next/navigation';
import {signalCanvasHref} from '@/lib/signal-tools';
export default async function SignalPage({searchParams}:{searchParams:Promise<Record<string,string|undefined>>}){
 redirect(signalCanvasHref(await searchParams));
}
