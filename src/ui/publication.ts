export const project = 'https://github.com/fench-9876/shici-huajing';

export interface Reading {
  title: string;
  author: string;
  route: string;
  source: string;
}

// 唯一的站外赞赏目的地来自正式构建配置。参数、片段和本地存储不能改变收款人。
export function cnbDestination(profile: string, site: string, page: URL): string | null {
  if (!profile || !site || page.protocol !== 'https:') return null;
  try {
    const deployment = new URL(site);
    const destination = new URL(profile);
    const path = (value: string) => value.replace(/\/index\.html$/, '/').replace(/\/$/, '');
    if (deployment.origin !== page.origin || path(deployment.pathname) !== path(page.pathname)
        || deployment.search || deployment.hash || deployment.username || deployment.password) return null;
    // CNB 的个人主页使用 /u/用户标识，保留个人路径的旧写法，拒绝顶层组织和仓库。
    if (destination.origin !== 'https://cnb.cool' || destination.username || destination.password
        || destination.search || destination.hash || !/^\/(?:u|users?)\/@?[a-z0-9][a-z0-9_.-]{0,99}\/?$/i.test(destination.pathname)) return null;
    return destination.href;
  } catch {
    return null;
  }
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
