const stage=document.getElementById('stage');
const percent=document.getElementById('percent');
const bar=document.getElementById('bar');
const track=document.querySelector('.track');
const retry=document.getElementById('retry');
window.splashApi.onProgress(({value,message,failed})=>{
  const n=Math.max(0,Math.min(100,Number(value)||0));
  stage.textContent=message;
  percent.textContent=n+'%';
  bar.style.width=n+'%';
  track.setAttribute('aria-valuenow',String(n));
  retry.hidden=!failed;
});
retry.addEventListener('click',()=>window.splashApi.retry());
