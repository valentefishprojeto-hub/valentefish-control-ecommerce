import {method} from '../_lib/http.js';
import {fetchVideos} from '../_lib/youtube/feed.js';

export default async function handler(req,res){
  if(!method(req,res,['GET'])) return;
  try{
    const videos=await fetchVideos({limit:12});
    res.setHeader('Cache-Control','public, s-maxage=900, stale-while-revalidate=86400');
    res.status(200).json({videos});
  }catch(error){
    res.setHeader('Cache-Control','public, s-maxage=60');
    res.status(502).json({error:'Vídeos indisponíveis',videos:[]});
  }
}
