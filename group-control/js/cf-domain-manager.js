/* ========================================
   Cloudflare 域名管理模块
   通过 CF API 管理多个账号的域名和子域名
   ======================================== */

const CFManager = {
  CF_API: 'https://api.cloudflare.com/client/v4',

  // 获取所有 CF 账号
  getAccounts() {
    return Utils.store.get('cf_accounts', []);
  },

  // 保存账号列表
  saveAccounts(accounts) {
    Utils.store.set('cf_accounts', accounts);
  },

  // 添加 CF 账号
  async addAccount(email, apiKey, name) {
    const accounts = this.getAccounts();
    if (accounts.find(a => a.email === email)) {
      Utils.toast('该邮箱账号已存在', 'warning');
      return false;
    }

    // 验证 API Key
    const valid = await this.verifyApiKey(email, apiKey);
    if (!valid) {
      Utils.toast('API Key 验证失败，请检查', 'error');
      return false;
    }

    const account = {
      id: Utils.uid(),
      email,
      apiKey,
      name: name || email,
      addedAt: new Date().toISOString(),
      lastSync: null
    };

    accounts.push(account);
    this.saveAccounts(accounts);
    this.addLog('🌐', `添加 CF 账号: ${email}`);
    Utils.toast('CF 账号添加成功', 'success');
    return true;
  },

  // 删除账号
  removeAccount(accountId) {
    let accounts = this.getAccounts();
    accounts = accounts.filter(a => a.id !== accountId);
    this.saveAccounts(accounts);

    const allDomains = Utils.store.get('cf_domains', {});
    delete allDomains[accountId];
    Utils.store.set('cf_domains', allDomains);

    this.addLog('🗑️', `删除 CF 账号`);
    Utils.toast('账号已删除', 'success');
  },

  // 验证 API Key
  async verifyApiKey(email, apiKey) {
    try {
      const resp = await fetch(`${this.CF_API}/user`, {
        headers: {
          'X-Auth-Email': email,
          'X-Auth-Key': apiKey,
          'Content-Type': 'application/json'
        }
      });
      const data = await resp.json();
      return data.success === true;
    } catch (err) {
      console.error('CF API verify error:', err);
      return false;
    }
  },

  // 获取域名列表
  async fetchDomains(account) {
    try {
      const resp = await fetch(`${this.CF_API}/zones?per_page=50`, {
        headers: {
          'X-Auth-Email': account.email,
          'X-Auth-Key': account.apiKey,
          'Content-Type': 'application/json'
        }
      });
      const data = await resp.json();
      if (data.success) {
        const domains = data.result.map(zone => ({
          id: zone.id,
          name: zone.name,
          status: zone.status,
          plan: zone.plan?.name || 'Free',
          nameServers: zone.name_servers || [],
          createdOn: zone.created_on,
          subdomains: []
        }));

        // 获取每个域名的子域名记录
        for (const domain of domains) {
          domain.subdomains = await this.fetchDNSRecords(account, domain.id);
        }

        // 存储到本地
        const allDomains = Utils.store.get('cf_domains', {});
        allDomains[account.id] = domains;
        Utils.store.set('cf_domains', allDomains);

        // 更新同步时间
        const accounts = this.getAccounts();
        const idx = accounts.findIndex(a => a.id === account.id);
        if (idx !== -1) {
          accounts[idx].lastSync = new Date().toISOString();
          this.saveAccounts(accounts);
        }

        return domains;
      }
      return [];
    } catch (err) {
      console.error('Fetch domains error:', err);
      Utils.toast('获取域名列表失败: ' + err.message, 'error');
      return [];
    }
  },

  // 获取 DNS 记录（子域名）
  async fetchDNSRecords(account, zoneId) {
    try {
      const resp = await fetch(`${this.CF_API}/zones/${zoneId}/dns_records?per_page=100`, {
        headers: {
          'X-Auth-Email': account.email,
          'X-Auth-Key': account.apiKey,
          'Content-Type': 'application/json'
        }
      });
      const data = await resp.json();
      if (data.success) {
        return data.result.map(record => ({
          id: record.id,
          type: record.type,
          name: record.name,
          content: record.content,
          proxied: record.proxied,
          ttl: record.ttl
        }));
      }
      return [];
    } catch (err) {
      console.error('Fetch DNS records error:', err);
      return [];
    }
  },

  // 创建子域名记录
  async createSubdomain(account, zoneId, subdomain, type, content, proxied) {
    try {
      const resp = await fetch(`${this.CF_API}/zones/${zoneId}/dns_records`, {
        method: 'POST',
        headers: {
          'X-Auth-Email': account.email,
          'X-Auth-Key': account.apiKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          type: type || 'A',
          name: subdomain,
          content: content,
          proxied: proxied !== false,
          ttl: 1
        })
      });
      const data = await resp.json();
      if (data.success) {
        this.addLog('➕', `创建子域名: ${subdomain}`);
        Utils.toast(`子域名 ${subdomain} 创建成功`, 'success');
        return data.result;
      } else {
        Utils.toast('创建失败: ' + (data.errors?.[0]?.message || '未知错误'), 'error');
        return null;
      }
    } catch (err) {
      Utils.toast('创建子域名失败: ' + err.message, 'error');
      return null;
    }
  },

  // 删除 DNS 记录
  async deleteDNSRecord(account, zoneId, recordId) {
    try {
      const resp = await fetch(`${this.CF_API}/zones/${zoneId}/dns_records/${recordId}`, {
        method: 'DELETE',
        headers: {
          'X-Auth-Email': account.email,
          'X-Auth-Key': account.apiKey,
          'Content-Type': 'application/json'
        }
      });
      const data = await resp.json();
      if (data.success) {
        this.addLog('🗑️', `删除 DNS 记录`);
        Utils.toast('DNS 记录已删除', 'success');
        return true;
      }
      return false;
    } catch (err) {
      Utils.toast('删除失败: ' + err.message, 'error');
      return false;
    }
  },

  // 批量创建子域名（用于新闻网）
  async batchCreateSubdomains(account, zoneId, subdomains, type, content, proxied) {
    const results = [];
    for (const sub of subdomains) {
      const result = await this.createSubdomain(account, zoneId, sub, type, content, proxied);
      results.push({ subdomain: sub, success: !!result, result });
      // 避免 API 限流
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    const successCount = results.filter(r => r.success).length;
    this.addLog('📦', `批量创建 ${successCount}/${subdomains.length} 个子域名`);
    return results;
  },

  // 获取缓存的域名数据
  getCachedDomains(accountId) {
    const allDomains = Utils.store.get('cf_domains', {});
    return allDomains[accountId] || [];
  },

  // 获取所有域名（跨账号）
  getAllDomains() {
    const allDomains = Utils.store.get('cf_domains', {});
    const accounts = this.getAccounts();
    const result = [];
    accounts.forEach(acc => {
      const domains = allDomains[acc.id] || [];
      domains.forEach(d => {
        result.push({ ...d, accountEmail: acc.email, accountId: acc.id });
      });
    });
    return result;
  },

  // 操作日志
  addLog(icon, message) {
    const logs = Utils.store.get('activity_logs', []);
    logs.unshift({ icon, message, time: new Date().toISOString(), module: 'cf' });
    if (logs.length > 100) logs.length = 100;
    Utils.store.set('activity_logs', logs);
  }
};
