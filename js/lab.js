/* NeedScientist — replacement for js/app.js */
const sb = window.supabase && supabase.createClient(NEEDSCIENTIST_SUPABASE_URL, NEEDSCIENTIST_SUPABASE_ANON_KEY);
let user = null;
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
let latestLoad = 0;


function tab(id) {
  for (const name of ['discover', 'write', 'rank']) {
    const section = $('#' + name);
    if (section) section.hidden = name !== id;
  }

  $('.hero').hidden=id!=='discover'
  $('#'+id).scrollIntoView()
  if(id==='rank' && !sb) $('#ranking').textContent='연결 실패 · 새로고침해 주세요.'
  if(id==='rank' && sb) loadRank()
}

async function signup() {
  const email = $('#email')?.value.trim();
  const password = $('#password')?.value;
  const username = $('#username')?.value.trim();
  const { error } = await sb.auth.signUp({email, password, options:{data:{username}}});
  $('#msg').textContent = error ? error.message : '가입 완료! 이메일 인증이 필요할 수 있습니다.';
}

async function signin() {
  const {data, error} = await sb.auth.signInWithPassword({
    email: $('#email')?.value.trim(), password: $('#password')?.value
  });
  if (error) { $('#msg').textContent = error.message; return; }
  user = data.user;
  $('#login')?.close();
  await update();
  await load();
}

async function update() {
  if ($('#auth')) $('#auth').textContent = user ? '로그아웃' : '로그인';
  if ($('#admin')) $('#admin').hidden = true;
  if (!user) return;
  const {data, error} = await sb.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (error) console.warn('프로필 확인 오류:', error);
  if ($('#admin')) $('#admin').hidden = data?.role !== 'admin';
}

let rows=[],only=false,notice=''
const ids=['title','field','body','method']
function read(k,d){try{return JSON.parse(localStorage.getItem('ns:'+k))??d}catch{return d}}
function save(k,v){try{localStorage.setItem('ns:'+k,JSON.stringify(v));return true}catch{return false}}
const saved=new Set(read('stars',[]))
function resetFilters(){
 $('#search').value=$('#topic').value='';only=false;render()
}
function render(){
 const q=$('#search').value.trim().toLowerCase(),topic=$('#topic').value
 const visible=rows.filter(h=>(!topic||topic===h.field)&&(!only||saved.has(String(h.id)))&&ids.some(k=>String(h[k]??'').toLowerCase().includes(q)))
 $('#saved').setAttribute('aria-pressed',only)
 $('#status').textContent=notice||('가설 '+visible.length+'건 · 저장 목록은 이 브라우저에만 남아요.')
 $('#list').innerHTML=visible.map(h=>{
 const star=saved.has(String(h.id))
 return `<article class="card"><span class="tag">${esc(h.field)}</span><h3>${esc(h.title)}</h3><p>${esc(h.body)}</p><div><button data-hyp-id="${esc(h.id)}">실험 보기</button><button aria-pressed="${star}" data-save="${esc(h.id)}">${star?'★ 저장됨':'☆ 저장'}</button></div></article>`
 }).join('') || (notice?'':only?'조건에 맞는 저장 가설이 없어요.':q||topic?'검색 조건을 바꿔 보세요.':'첫 가설을 제안해 보세요.')
 if(notice.includes('실패'))$('#list').insertAdjacentHTML('beforeend','<button id="retry">다시 시도</button>')
}
async function load(){
 const current=++latestLoad
 notice='가설을 불러오는 중…';render()
 try{
 const {data,error}=await sb.from('hypotheses').select('*').order('created_at',{ascending:false})
 if(current!==latestLoad)return
 if(error)throw error
 rows=data||[];notice=''
 }catch{if(current!==latestLoad)return;notice='가설 연결 실패 · 네트워크를 확인해 주세요.'}
 render()
}
async function openHyp(id) {
 const h=rows.find(x=>String(x.id)===id)
 if(!h)return
  const detail = $('#detail');
  if (!detail) return;
  detail.innerHTML = `
    <button type="button" aria-label="닫기" class="x" data-close-detail>×</button>
    <span class="tag">${esc(h.field)}</span>
    <h2>${esc(h.title)}</h2>
    <p>${esc(h.body)}</p>
    <h3>실험 방법</h3><p>${esc(h.method)}</p>
    ${user ? `<form id="proof"><textarea id="result" placeholder="실험 결과" required></textarea><small>공개될 수 있는 사진만 첨부하세요. 최대 5MB</small><input id="photo" type="file" accept="image/png,image/jpeg,image/webp"><button type="submit">검증 요청</button></form>` : '<p>결과 제출은 로그인 후 가능합니다.</p>'}`;
  detail.showModal();
  detail.querySelector('[data-close-detail]')?.addEventListener('click', () => detail.close());
  if (user) $('#proof').onsubmit = e => submitProof(e, id);
}

async function submitProof(e, id) {
  e.preventDefault();
  if (!user) return alert('로그인이 필요합니다.');
  const form = e.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  try {
    const file = $('#photo')?.files?.[0];
    let url = null;
    if (file) {
      if(!/^image\/(png|jpeg|webp)$/.test(file.type))return alert("PNG, JPEG, WebP 사진만 가능합니다.")
      if (file.size > 5 * 1024 * 1024) return alert('사진은 5MB 이하만 가능합니다.');
      const path = `${user.id}/${crypto.randomUUID()}-${file.name.replace(/[^\w.-]/g, '_')}`;
      const uploaded = await sb.storage.from('experiment-evidence').upload(path, file);
      if (uploaded.error) throw uploaded.error;
      url = sb.storage.from('experiment-evidence').getPublicUrl(path).data.publicUrl;
    }
    const {error} = await sb.from('experiments').insert({
      hypothesis_id:id, user_id:user.id, result_text:$('#result').value, photo_url:url
    });
    if (error) throw error;
    $('#detail')?.close();
    alert('실험 결과가 제출되었습니다. 관리자 승인 후 포인트가 지급될 수 있습니다.');
  } catch (error) {
    console.error('실험 제출 오류:', error);
    alert('실험 제출 실패: ' + error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

async function submitHypothesis(e) {
  e.preventDefault();
  if (!user) { $('#login')?.showModal(); return; }
  const form = e.currentTarget;
  const button = form.querySelector('button[type="submit"]') || form.querySelector('button');
  if (button) button.disabled = true;
  try {
    const {error} = await sb.from('hypotheses').insert({
      user_id:user.id, title:$('#title').value, field:$('#field').value,
      body:$('#body').value, method:$('#method').value
    });
    if (error) throw error;
    form.reset();
    save('draft',null);$('#draft').textContent='';resetFilters();load(); // 새 가설을 전체 목록에서 바로 표시
    tab('discover');
    alert('가설 등록 완료! 포인트는 서버의 지급 규칙에 따라 반영됩니다.');
  } catch (error) {
    console.error('가설 등록 오류:', error);
    alert('가설 등록 실패: ' + error.message);
  } finally {
    if (button) button.disabled = false;
  }
}

async function loadRank() {
  const ranking = $('#ranking');
  if (!ranking) return;
  const {data, error} = await sb.from('profiles').select('username,points').order('points', {ascending:false}).limit(50);
  if (error) {
    console.error('랭킹 조회 오류:', error);
    ranking.textContent = '랭킹을 불러오지 못했습니다: ' + error.message;
    return;
  }
  ranking.innerHTML = (data || []).map((x,i) => `<div class="rank"><b>${i+1}</b><span>${esc(x.username || 'Scientist')}</span><strong>${Number(x.points || 0)}P</strong></div>`).join('') || '<p>랭킹 데이터가 없습니다.</p>';
}

async function changePassword() {
  const {data:{session}, error:sessionError} = await sb.auth.getSession();
  if (sessionError || !session) return alert('인증 세션이 없습니다. 비밀번호 재설정 이메일을 다시 열어주세요.');
  const password = prompt('새 비밀번호를 입력하세요. (8자 이상)');
  if (password === null) return;
  if (password.length < 8) return alert('비밀번호는 8자 이상이어야 합니다.');
  const {error} = await sb.auth.updateUser({password});
  alert(error ? '비밀번호 변경 실패: ' + error.message : '비밀번호가 변경되었습니다!');
}

function initNeedScientist() {
  const searchBox = $('#search');
  if (searchBox) {
    searchBox.value = '';
    searchBox.setAttribute('autocomplete', 'off');
  }

  $('#auth')?.addEventListener('click', async () => {
    if (user) {
      const {error} = await sb.auth.signOut();
      if (error) return alert('로그아웃 실패: ' + error.message);
      user = null;
      await update();
      await load();
    } else $('#login')?.showModal();
  });
  if ($('#hypForm')) $('#hypForm').onsubmit = submitHypothesis;
  $('#search').oninput=$('#topic').onchange=render
  $('#topic').innerHTML+=$('#field').innerHTML
  $('#saved').onclick=()=>{only=!only;render()}
  $('#clear').onclick=resetFilters
  const draft=read('draft',null)
  if(draft)ids.forEach(k=>$('#'+k).value=draft[k]??'')
  $('#draft').textContent=draft?'이 브라우저에서 초안을 복원했어요.':'초안은 이 브라우저에 자동 저장됩니다.'
  $('#hypForm').oninput=()=>{
    $('#draft').textContent=save('draft',Object.fromEntries(ids.map(k=>[k,$('#'+k).value])))?'이 브라우저에 초안 저장됨':'초안 저장 실패'
  }
  if(location.hash==='#write')tab('write')
  $('#list').addEventListener('click',e=>{
    if(e.target.id==='retry')return sb?load():location.reload()
    const id=e.target.dataset.save
    if(!id)return
    if(saved.has(id))saved.delete(id);else saved.add(id)
    if(!save('stars',[...saved]))alert('브라우저 저장 실패')
    render()
  })
  $('#list')?.addEventListener('click', e => {
    const button = e.target.closest('[data-hyp-id]');
    if (button) openHyp(button.dataset.hypId);
  });
  if(!sb){
    $('#msg').textContent='연결 실패 · 새로고침해 주세요.'
    $('#login .actions').hidden=true
    load();return
  }
  sb.auth.onAuthStateChange((_event, session) => {
    user = session?.user || null;
    // 콜백 안에서 Supabase 비동기 요청을 직접 기다리지 않음
    setTimeout(() => { update(); });
  });
  (async () => {
    const {data, error} = await sb.auth.getSession();
    if (error) console.warn('세션 확인 오류:', error);
    user = data?.session?.user || null;
    update();
    await load();
  })();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initNeedScientist);
else initNeedScientist();

