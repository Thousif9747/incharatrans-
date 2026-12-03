
import {useEffect,useState} from 'react'
import {Download} from 'lucide-react'
type InstallEvent=Event & {prompt:()=>Promise<void>;userChoice:Promise<{outcome:'accepted'|'dismissed'}>}
export function InstallAction(){
 const [event,setEvent]=useState<InstallEvent|null>(null)
 const [help,setHelp]=useState(false)
 const [installed,setInstalled]=useState(()=>matchMedia('(display-mode: standalone)').matches)
 useEffect(()=>{
  function ready(e:Event){e.preventDefault();setEvent(e as InstallEvent)}
  function complete(){setEvent(null);setInstalled(true)}
  window.addEventListener('beforeinstallprompt',ready)
  window.addEventListener('appinstalled',complete)
  return ()=>{window.removeEventListener('beforeinstallprompt',ready);window.removeEventListener('appinstalled',complete)}
 },[])
 if(installed)return null
 return <><button onClick={async()=>{if(!event){setHelp(!help);return}await event.prompt();const result=await event.userChoice;if(result.outcome==='accepted')setInstalled(true);setEvent(null)}}><Download size={17}/>Install AquaTrack</button>{help&&<p className="muted">Open your browser menu and look for Install app or Add to Home Screen.</p>}</>
}
