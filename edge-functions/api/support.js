// 只有正式站的赞赏弹窗使用这个固定来源。预览、HTTP 和其他主机均不提供码图。
// 只请求公开的站点数据，不转发访客的 Cookie、查询参数和请求头。
export async function onRequestGet({request}) {
  const url = new URL(request.url);
  if (url.origin !== 'https://www.shici-huajing.cn' || url.search) return new Response(null, {status:404});
  try {
    const result = await fetch('https://fench-9876.github.io/shici-huajing/support.json', {redirect:'manual'});
    if (result.status !== 200 || !result.headers.get('content-type')?.includes('application/json')) throw Error();
    return new Response(result.body, {headers:{
      'Content-Type':'application/json',
      'Cache-Control':'public, max-age=120',
      'Cross-Origin-Resource-Policy':'same-origin',
      'X-Content-Type-Options':'nosniff'
    }});
  } catch {
    return new Response(null,{status:503,headers:{'Cache-Control':'no-store'}});
  }
}
