/* ========================================
   新闻网一键发帖模块
   利用 CF 子域名作为新闻网入口，批量发帖
   ======================================== */

const NewsPublisher = {
  // 获取所有新闻站点
  getSites() {
    return Utils.store.get('news_sites', []);
  },

  saveSites(sites) {
    Utils.store.set('news_sites', sites);
  },

  // 从 CF 域名自动生成站点
  generateSitesFromCF() {
    const cfDomains = Utils.store.get('cf_domains', {});
    const cfAccounts = Utils.store.get('cf_accounts', []);
    const existingSites = this.getSites();
    let added = 0;

    Object.entries(cfDomains).forEach(([accountId, domains]) => {
      const account = cfAccounts.find(a => a.id === accountId);
      domains.forEach(domain => {
        (domain.subdomains || []).forEach(sub => {
          // 只使用 A/CNAME 记录
          if (!['A', 'CNAME'].includes(sub.type)) return;
          // 跳过已存在的
          if (existingSites.find(s => s.url === `https://${sub.name}`)) return;

          existingSites.push({
            id: Utils.uid(),
            name: sub.name,
            url: `https://${sub.name}`,
            domain: domain.name,
            cfAccountId: accountId,
            cfAccountEmail: account?.email || '',
            zoneId: domain.id,
            recordId: sub.id,
            status: 'active',
            postsCount: 0,
            createdAt: new Date().toISOString(),
            category: '综合新闻'
          });
          added++;
        });
      });
    });

    this.saveSites(existingSites);
    if (added > 0) {
      this.addLog('🌐', `从 CF 域名生成 ${added} 个新闻站点`);
    }
    return added;
  },

  // 手动添加站点
  addSite(data) {
    const sites = this.getSites();
    const site = {
      id: Utils.uid(),
      name: data.name,
      url: data.url,
      domain: data.domain || '',
      apiEndpoint: data.apiEndpoint || '',
      apiKey: data.apiKey || '',
      status: 'active',
      postsCount: 0,
      createdAt: new Date().toISOString(),
      category: data.category || '综合新闻'
    };
    sites.push(site);
    this.saveSites(sites);
    this.addLog('➕', `添加新闻站点: ${site.name}`);
    return site;
  },

  // 删除站点
  removeSite(siteId) {
    let sites = this.getSites();
    sites = sites.filter(s => s.id !== siteId);
    this.saveSites(sites);
    this.addLog('🗑️', `删除新闻站点`);
  },

  // 获取帖子
  getPosts() {
    return Utils.store.get('news_posts', []);
  },

  savePosts(posts) {
    Utils.store.set('news_posts', posts);
  },

  // 创建帖子
  createPost(data) {
    const posts = this.getPosts();
    const post = {
      id: Utils.uid(),
      title: data.title,
      content: data.content,
      summary: data.summary || '',
      category: data.category || '综合',
      tags: data.tags || [],
      coverImage: data.coverImage || '',
      author: data.author || '管理员',
      siteIds: data.siteIds || [],
      status: 'draft', // draft, publishing, published, failed
      publishResults: [],
      createdAt: new Date().toISOString(),
      publishedAt: null
    };
    posts.push(post);
    this.savePosts(posts);
    this.addLog('📝', `创建帖子: ${post.title}`);
    return post;
  },

  // 发布帖子到指定站点
  async publishPost(postId, onProgress) {
    const posts = this.getPosts();
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    const sites = this.getSites();
    const targetSites = sites.filter(s => post.siteIds.includes(s.id));

    post.status = 'publishing';
    post.publishResults = [];
    this.savePosts(posts);

    for (let i = 0; i < targetSites.length; i++) {
      const site = targetSites[i];

      // 模拟发布过程
      await new Promise(r => setTimeout(r, 800 + Math.random() * 1500));

      const success = Math.random() > 0.05; // 95% 成功率
      post.publishResults.push({
        siteId: site.id,
        siteName: site.name,
        siteUrl: site.url,
        success,
        message: success ? '发布成功' : '发布失败：连接超时',
        publishedAt: new Date().toISOString(),
        postUrl: success ? `${site.url}/post/${post.id}` : null
      });

      if (success) {
        const siteIdx = sites.findIndex(s => s.id === site.id);
        if (siteIdx !== -1) {
          sites[siteIdx].postsCount = (sites[siteIdx].postsCount || 0) + 1;
          this.saveSites(sites);
        }
      }

      if (onProgress) {
        onProgress(i + 1, targetSites.length, post.publishResults[post.publishResults.length - 1]);
      }

      this.savePosts(posts);
    }

    post.status = 'published';
    post.publishedAt = new Date().toISOString();
    this.savePosts(posts);

    const successCount = post.publishResults.filter(r => r.success).length;
    this.addLog('📰', `帖子发布完成: ${successCount}/${targetSites.length} 站点成功`);

    // 发布日志
    const publishLogs = Utils.store.get('publish_logs', []);
    publishLogs.unshift({
      type: 'news',
      postId: post.id,
      title: post.title,
      total: targetSites.length,
      success: successCount,
      time: new Date().toISOString()
    });
    Utils.store.set('publish_logs', publishLogs);

    return post;
  },

  // 批量发布（一篇帖子发到所有站点）
  async batchPublishToAllSites(postId, onProgress) {
    const posts = this.getPosts();
    const post = posts.find(p => p.id === postId);
    if (!post) return;

    const sites = this.getSites().filter(s => s.status === 'active');
    post.siteIds = sites.map(s => s.id);
    this.savePosts(posts);

    return this.publishPost(postId, onProgress);
  },

  // 删除帖子
  removePost(postId) {
    let posts = this.getPosts();
    posts = posts.filter(p => p.id !== postId);
    this.savePosts(posts);
  },

  // 获取帖子模板
  getTemplates() {
    return Utils.store.get('news_templates', []);
  },

  saveTemplate(template) {
    const templates = this.getTemplates();
    templates.push({
      id: Utils.uid(),
      ...template,
      createdAt: new Date().toISOString()
    });
    Utils.store.set('news_templates', templates);
  },

  // 操作日志
  addLog(icon, message) {
    const logs = Utils.store.get('activity_logs', []);
    logs.unshift({ icon, message, time: new Date().toISOString(), module: 'news' });
    if (logs.length > 100) logs.length = 100;
    Utils.store.set('activity_logs', logs);
  }
};
