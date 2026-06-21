/* ========================================
   抖音群控模块
   管理多个抖音账号，批量上传和发布视频
   ======================================== */

const DouyinControl = {
  // 获取所有账号
  getAccounts() {
    return Utils.store.get('douyin_accounts', []);
  },

  saveAccounts(accounts) {
    Utils.store.set('douyin_accounts', accounts);
  },

  // 添加账号
  addAccount(data) {
    const accounts = this.getAccounts();
    if (accounts.find(a => a.username === data.username)) {
      Utils.toast('该账号已存在', 'warning');
      return false;
    }
    const account = {
      id: Utils.uid(),
      username: data.username,
      nickname: data.nickname || data.username,
      avatar: data.avatar || '',
      cookie: data.cookie || '',
      status: 'offline',
      followers: data.followers || 0,
      videos: data.videos || 0,
      likes: data.likes || 0,
      addedAt: new Date().toISOString(),
      lastActive: null,
      group: data.group || '默认分组',
      notes: data.notes || ''
    };
    accounts.push(account);
    this.saveAccounts(accounts);
    this.addLog('👤', `添加抖音账号: ${account.nickname}`);
    Utils.toast('账号添加成功', 'success');
    return true;
  },

  // 批量添加账号
  batchAddAccounts(list) {
    let added = 0;
    list.forEach(item => {
      if (this.addAccount(item)) added++;
    });
    this.addLog('📦', `批量添加 ${added} 个抖音账号`);
    return added;
  },

  // 更新账号
  updateAccount(id, updates) {
    const accounts = this.getAccounts();
    const idx = accounts.findIndex(a => a.id === id);
    if (idx !== -1) {
      accounts[idx] = { ...accounts[idx], ...updates };
      this.saveAccounts(accounts);
    }
  },

  // 删除账号
  removeAccount(id) {
    let accounts = this.getAccounts();
    const account = accounts.find(a => a.id === id);
    accounts = accounts.filter(a => a.id !== id);
    this.saveAccounts(accounts);
    this.addLog('🗑️', `删除抖音账号: ${account?.nickname || id}`);
    Utils.toast('账号已删除', 'success');
  },

  // 批量删除
  batchRemove(ids) {
    let accounts = this.getAccounts();
    accounts = accounts.filter(a => !ids.includes(a.id));
    this.saveAccounts(accounts);
    this.addLog('🗑️', `批量删除 ${ids.length} 个账号`);
  },

  // 获取分组
  getGroups() {
    const accounts = this.getAccounts();
    const groups = new Set(accounts.map(a => a.group || '默认分组'));
    return Array.from(groups);
  },

  // 获取发布任务
  getPublishTasks() {
    return Utils.store.get('douyin_publish_tasks', []);
  },

  savePublishTasks(tasks) {
    Utils.store.set('douyin_publish_tasks', tasks);
  },

  // 创建发布任务
  createPublishTask(data) {
    const tasks = this.getPublishTasks();
    const task = {
      id: Utils.uid(),
      title: data.title,
      description: data.description || '',
      hashtags: data.hashtags || [],
      videoFile: data.videoFile || null,
      videoName: data.videoName || '',
      videoSize: data.videoSize || 0,
      coverImage: data.coverImage || null,
      accountIds: data.accountIds || [],
      status: 'pending', // pending, running, completed, failed
      scheduledAt: data.scheduledAt || null,
      createdAt: new Date().toISOString(),
      completedAt: null,
      results: [],
      publishMode: data.publishMode || 'immediate' // immediate, scheduled, interval
    };
    tasks.push(task);
    this.savePublishTasks(tasks);
    this.addLog('📋', `创建发布任务: ${task.title}`);
    return task;
  },

  // 执行发布任务（模拟）
  async executePublishTask(taskId, onProgress) {
    const tasks = this.getPublishTasks();
    const task = tasks.find(t => t.id === taskId);
    if (!task) return;

    task.status = 'running';
    task.results = [];
    this.savePublishTasks(tasks);

    const accounts = this.getAccounts();
    const targetAccounts = accounts.filter(a => task.accountIds.includes(a.id));

    for (let i = 0; i < targetAccounts.length; i++) {
      const account = targetAccounts[i];

      // 模拟发布过程
      await new Promise(r => setTimeout(r, 1000 + Math.random() * 2000));

      const success = Math.random() > 0.1; // 90% 成功率模拟
      task.results.push({
        accountId: account.id,
        accountName: account.nickname,
        success,
        message: success ? '发布成功' : '发布失败：Cookie 已过期',
        publishedAt: new Date().toISOString()
      });

      if (success) {
        this.updateAccount(account.id, {
          lastActive: new Date().toISOString(),
          videos: (account.videos || 0) + 1
        });
      }

      if (onProgress) {
        onProgress(i + 1, targetAccounts.length, task.results[task.results.length - 1]);
      }

      this.savePublishTasks(tasks);
    }

    task.status = task.results.some(r => !r.success) ? 'completed' : 'completed';
    task.completedAt = new Date().toISOString();
    this.savePublishTasks(tasks);

    const successCount = task.results.filter(r => r.success).length;
    this.addLog('🎬', `发布完成: ${successCount}/${targetAccounts.length} 成功`);

    // 记录到发布日志
    const publishLogs = Utils.store.get('publish_logs', []);
    publishLogs.unshift({
      type: 'video',
      taskId: task.id,
      title: task.title,
      total: targetAccounts.length,
      success: successCount,
      time: new Date().toISOString()
    });
    Utils.store.set('publish_logs', publishLogs);

    return task;
  },

  // 删除任务
  removeTask(taskId) {
    let tasks = this.getPublishTasks();
    tasks = tasks.filter(t => t.id !== taskId);
    this.savePublishTasks(tasks);
  },

  // 操作日志
  addLog(icon, message) {
    const logs = Utils.store.get('activity_logs', []);
    logs.unshift({ icon, message, time: new Date().toISOString(), module: 'douyin' });
    if (logs.length > 100) logs.length = 100;
    Utils.store.set('activity_logs', logs);
  }
};
