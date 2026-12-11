export const CHANNEL_ID='UCypp2e-982FOZP5GVnl4B0g';
export const FEED_URL=`https://www.youtube.com/feeds/videos.xml?channel_id=${CHANNEL_ID}`;

const ENTITIES={'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&#39;':"'",'&apos;':"'"};
const decode=text=>text.replace(/&(amp|lt|gt|quot|apos|#39);/g,match=>ENTITIES[match]);
const tag=(block,name)=>{
  const match=block.match(new RegExp(`<${name}>([^<]*)</${name}>`));
  return match?decode(match[1]).trim():'';
};

export function parseFeed(xml,limit=15){
  const entries=String(xml||'').match(/<entry>[\s\S]*?<\/entry>/g)||[];
  return entries.map(entry=>({
    id:tag(entry,'yt:videoId'),
    title:tag(entry,'title'),
    publishedAt:tag(entry,'published')
  })).filter(video=>/^[\w-]{11}$/.test(video.id)&&video.title)
    .sort((a,b)=>String(b.publishedAt).localeCompare(String(a.publishedAt)))
    .slice(0,limit);
}

export async function fetchVideos({fetcher=fetch,limit=15}={}){
  const response=await fetcher(FEED_URL,{headers:{'user-agent':'Mozilla/5.0'},signal:AbortSignal.timeout(6000)});
  if(!response.ok) throw new Error(`YouTube respondeu ${response.status}`);
  return parseFeed(await response.text(),limit);
}
