import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRequire} from 'node:module';
const {parse, search} = createRequire(import.meta.url)('../naia_studio_import.js');

test('Tag Search gets built-ins even without an import, including Korean, years, and initials', () => {
  assert.equal(search([], '최고품질','general',1)[0].tag, 'best quality');
  assert.equal(search([], '2024년')[0].tag, 'year 2024');
  assert.equal(search([], 'ㅌㅁㅂㄱ')[0].tag, 'transparent background');
  assert.equal(search([], '게임 스탠딩')[0].tag, 'visual novel sprite');
  assert.deepEqual(search([], '품질','artist'), []);
  assert.deepEqual(search([], ''), []);
  assert.equal(search([], 'year', 'all', 4).length, 4);
});

test('personal UTF-8/BOM translation CSV honors quotes, repeated names, and multi-line fields', async () => {
  const {rows,duplicates,skipped} = await parse('\ufefftag,translation\r\nBlue_sky,"파란 하늘,창공"\r\nblue sky,중복\r\nmissing\r\nriver,"강 ""물""\n풍경"');
  assert.equal(duplicates,1);
  assert.equal(skipped,1);
  assert.equal(rows.length,2);
  assert.equal(search(rows,'창공')[0].tag, 'Blue_sky');
  assert.equal(search(rows,'ㅍㄹㅎㄴ')[0].group, '개인 사전');
  assert.equal(search(rows,'blue sky')[0].cat,'general');
  assert.equal(search(rows,'river')[0].desc,'강 "물" 풍경');
});

test('Danbooru aliases obey tabs and preserve native fields; header translations may be reordered',async()=>{
  const {rows}=await parse('mask,0,103,"가면,복면"\nstar,1,7320,예시작가\nhero,4,1,주인공\nnovel,3,43,작품예시');
  assert.equal(search(rows,'예시','artist')[0].count,7320);
  assert.equal(search(rows,'복면','general')[0].tag,'mask');
  assert.equal(search(rows,'hero','character')[0].category,'character');
  assert.deepEqual(search(rows,'작품예시','general'),[]);
  const tsv=await parse('한글명\t그림수\t태그\t분류\n별빛\t890\tstar light\t일반');
  assert.equal(search(tsv.rows,'별빛')[0].count,890);
  assert.equal(search(tsv.rows,'별빛')[0].tag,'star light');
});

test('personal matches take precedence over repeated built-ins and exact matches rank first',async()=>{
  const {rows}=await parse('sunset,노을\nsun,해\nfull_body,전신');
  assert.equal(search(rows,'sun','all',1)[0].tag,'sun');
  assert.equal(search(rows,'전신').length,1);
  assert.equal(search(rows,'전신')[0].group,'개인 사전');
  assert.equal(search(rows,'전신','all',0).length,0);
});

test('rejects malformed or oversized files before replacement and cancels at a chunk boundary',async()=>{
  await assert.rejects(parse('bad,"broken'),/따옴표/);
  await assert.rejects(parse('abc'),/가져올 항목/);
  await assert.rejects(parse('tag,x\0bin'),/UTF-8/);
  await assert.rejects(parse('X'.repeat(8*1024*1024+1)),/8MB/);
  await assert.rejects(parse('sky,하늘\n'.repeat(3002),()=>false),/취소/);
});
