// 只在加载失败后更换地址。WebKit 可能在同一文档里复用上一次失败的图像请求。
// 版本按单个文件保留，回到该地点时无需再次触发失败，也不会影响其他画面。
const revisions=new Map<string,number>();
export function markFailed(path:string){
  revisions.set(path,(revisions.get(path)||0)+1);
}
export function mediaURL(path:string){
  const version=revisions.get(path);
  return ((import.meta as any).env?.BASE_URL??'./')+path+(version?'?retry='+version:'');
}
