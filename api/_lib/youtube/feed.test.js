import test from 'node:test';
import assert from 'node:assert/strict';
import {parseFeed,fetchVideos} from './feed.js';

const entry=(id,title,date)=>`<entry><id>yt:video:${id}</id><yt:videoId>${id}</yt:videoId><title>${title}</title><published>${date}</published></entry>`;
const xml=`<feed><title>Canal</title><published>2026-02-20T00:00:00+00:00</published>${entry('aaaaaaaaaaa','Velho &amp; bom','2026-12-01T10:00:00+00:00')}${entry('bbbbbbbbbbb','Novo 🔥','2026-12-09T10:00:00+00:00')}${entry('curto','Inválido','2026-12-10T10:00:00+00:00')}</feed>`;

test('parseFeed ordena do mais novo, decodifica e ignora ids inválidos',()=>{
  const videos=parseFeed(xml);
  assert.deepEqual(videos.map(v=>v.id),['bbbbbbbbbbb','aaaaaaaaaaa']);
  assert.equal(videos[1].title,'Velho & bom');
});

test('parseFeed respeita limite e entrada vazia',()=>{
  assert.equal(parseFeed(xml,1).length,1);
  assert.deepEqual(parseFeed(''),[]);
});

test('fetchVideos falha quando o YouTube não responde ok',async()=>{
  await assert.rejects(fetchVideos({fetcher:async()=>({ok:false,status:500})}),/500/);
  const videos=await fetchVideos({fetcher:async()=>({ok:true,text:async()=>xml})});
  assert.equal(videos.length,2);
});
