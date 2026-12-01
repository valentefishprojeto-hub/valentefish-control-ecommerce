import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {testDatabase} from './test-db.js';
import {campaignCaption,campaignImage,publishCampaign} from './campaign.js';

test('peça institucional não usa produto nem preço',async()=>{
  const image=await campaignImage();
  const meta=await sharp(image).metadata();
  assert.equal(meta.width,1080);
  assert.equal(meta.height,1350);
  const caption=campaignCaption({APP_URL:'https://loja.test'});
  assert.match(caption,/utm_source=instagram/);
  assert.doesNotMatch(caption,/R\$|Yellow Tang/);
});

test('teste publica uma vez apenas na conta @valentefish',async t=>{
  const {sql,close}=await testDatabase();t.after(close);
  const env={IG_PUBLISH_ENABLED:'true',IG_ACCESS_TOKEN:'test',IG_BUSINESS_ID:'123',APP_URL:'https://loja.test'};
  let publications=0;
  const provider={profile:async()=>({id:'123',username:'valentefish'}),create:async()=> 'container',status:async()=> 'FINISHED',publish:async()=>{publications++;return 'media-1';}};
  const args={sql,env,provider,render:async()=>Buffer.from('jpg'),upload:async()=> 'https://loja.test/test.jpg'};
  assert.deepEqual(await publishCampaign(args),{status:'published',mediaId:'media-1'});
  assert.deepEqual(await publishCampaign(args),{status:'published',mediaId:'media-1',alreadyPublished:true});
  assert.equal(publications,1);
  await assert.rejects(()=>publishCampaign({...args,provider:{...provider,profile:async()=>({id:'123',username:'tironitech'})}}),/não é @valentefish/);
  assert.equal(publications,1);
});
