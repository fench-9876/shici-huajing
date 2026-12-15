export const project = 'https://github.com/fench-9876/shici-huajing';

export interface Reading {
  title: string;
  author: string;
  route: string;
  source: string;
}

export function isSupportSite(site: string, page: URL): boolean {
  if (!site || page.protocol !== 'https:') return false;
  try {
    const deployment = new URL(site);
    const path = (value: string) => value.replace(/\/index\.html$/, '/').replace(/\/$/, '');
    return deployment.origin === page.origin && path(deployment.pathname) === path(page.pathname)
      && !deployment.search && !deployment.hash && !deployment.username && !deployment.password;
  } catch {
    return false;
  }
}

// 参数、片段和本地存储不能改变收款人。
export function cnbDestination(profile: string, site: string, page: URL): string | null {
  if (!profile || !isSupportSite(site, page)) return null;
  try {
    const destination = new URL(profile);
    // CNB 的个人主页使用 /u/用户标识，保留个人路径的旧写法，拒绝顶层组织和仓库。
    if (destination.origin !== 'https://cnb.cool' || destination.username || destination.password
        || destination.search || destination.hash || !/^\/(?:u|users?)\/@?[a-z0-9][a-z0-9_.-]{0,99}\/?$/i.test(destination.pathname)) return null;
    return destination.href;
  } catch {
    return null;
  }
}

// 指纹同时绑定 CNB 主页和完整的 JPEG。只有指纹匹配后才解析并展示。
export async function readSupport(bytes: ArrayBuffer, digest: string, site: string, page: URL) {
  if (!isSupportSite(site, page) || bytes.byteLength > 180000) throw Error('无效赞赏配置');
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  if (Array.from(hash, b => b.toString(16).padStart(2,'0')).join('') !== digest) throw Error('赞赏码校验失败');
  const {profile, image} = JSON.parse(new TextDecoder().decode(bytes));
  const url = typeof profile === 'string' && cnbDestination(profile, site, page);
  if (!url || typeof image !== 'string' || !/^\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(image)) throw Error('无效赞赏数据');
  return { profile: url, src: 'data:image/jpeg;base64,' + image };
}

export function correction(reading?: Reading) {
  const title = reading ? '校勘 · ' + reading.author + '《' + reading.title + '》' : '诗文校勘';
  const details = reading
    ? [title, '站内位置：' + reading.route, '所据文本：' + reading.source]
    : ['作品或页面：', '作者：'];
  const body = [...details, '', '现有写法：', '建议改为：', '版本、卷页或可核查链接：'].join('\n');
  const target = new URL(project + '/issues/new');
  target.searchParams.set('title', Array.from(title).slice(0, 96).join(''));
  target.searchParams.set('body', body);
  return { href: target.href, body };
}
