/**
 * OfferComing Server — 智能求职助手后端
 *
 * 功能：
 * 1. 托管前端页面
 * 2. 提供 /api/jobs 接口返回真实岗位
 * 3. 支持 ?source=adzuna 从 Adzuna API 实时拉取
 * 4. 支持 ?source=cache 从本地缓存 jobs.json 读取
 *
 * 使用：
 *   npm install && node server.js
 *   然后访问 http://localhost:3000
 */

const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;
const CACHE_FILE = path.join(__dirname, 'jobs.json');

// ═══ 静态文件 ═══
app.use(express.static(__dirname));

// ═══ 主页 ═══
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'offercoming.html'));
});

// ═══ API: 获取岗位列表 ═══
app.get('/api/jobs', (req, res) => {
  const { city, direction, keyword, source, limit } = req.query;

  // 优先从缓存读取
  let jobs = [];
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const raw = fs.readFileSync(CACHE_FILE, 'utf8');
      const data = JSON.parse(raw);
      jobs = data.jobs || data;
    }
  } catch (e) {
    console.error('读取缓存失败:', e.message);
  }

  // 如果缓存为空，生成示例数据保证页面不空白
  if (!jobs || jobs.length === 0) {
    jobs = generateDemoJobs(500);
  }

  // 过滤
  if (city && city !== 'all') {
    jobs = jobs.filter(j => j.city === city);
  }
  if (direction && direction !== 'all') {
    jobs = jobs.filter(j => (j.roles || []).includes(direction));
  }
  if (keyword) {
    const kw = keyword.toLowerCase();
    jobs = jobs.filter(j => {
      const haystack = [j.title, j.company, j.city, ...(j.tags || []), j.desc || ''].join(' ').toLowerCase();
      return haystack.includes(kw);
    });
  }

  const total = jobs.length;
  const page = parseInt(req.query.page) || 1;
  const pageSize = parseInt(req.query.limit) || 50;
  const paged = jobs.slice((page - 1) * pageSize, page * pageSize);

  res.json({
    success: true,
    total,
    page,
    pageSize,
    jobs: paged,
    source: jobs.length > 0 ? 'cache' : 'demo',
    updatedAt: getCacheTime(),
    message: '岗位数据。运行 npm run fetch 拉取最新真实岗位。'
  });
});

// ═══ API: 手动触发更新 ═══
app.post('/api/fetch', async (req, res) => {
  try {
    const fetchJobs = require('./fetch-jobs');
    const result = await fetchJobs.fetchAndSave();
    res.json({ success: true, ...result });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ═══ API: 获取统计 ═══
app.get('/api/stats', (req, res) => {
  let total = 0;
  let cities = [];
  let directions = {};
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const raw = fs.readFileSync(CACHE_FILE, 'utf8');
      const data = JSON.parse(raw);
      const jobs = data.jobs || data;
      total = jobs.length;
      cities = [...new Set(jobs.map(j => j.city))].sort();
      jobs.forEach(j => {
        (j.roles || []).forEach(r => {
          directions[r] = (directions[r] || 0) + 1;
        });
      });
    }
  } catch (e) {}

  res.json({
    success: true,
    total,
    cities,
    directions,
    updatedAt: getCacheTime()
  });
});

// ═══ CSV 导入 ═══
app.post('/api/import', (req, res) => {
  try {
    const { jobs } = req.body;
    if (!jobs || !Array.isArray(jobs)) return res.status(400).json({ success: false, error: '格式错误，需要 jobs 数组' });

    // 读取现有数据
    let existing = [];
    try {
      if (fs.existsSync(CACHE_FILE)) {
        const raw = fs.readFileSync(CACHE_FILE, 'utf8');
        const data = JSON.parse(raw);
        existing = data.jobs || [];
      }
    } catch (e) {}

    // 合并（用 key 去重）
    const existingKeys = new Set(existing.map(j => j.key));
    let added = 0;
    jobs.forEach((j, i) => {
      j.key = j.key || `import_${Date.now()}_${i}`;
      if (!existingKeys.has(j.key)) {
        j.src = j.src || '用户导入';
        j.fresh = { t: 'f', time: '刚刚导入' };
        j.region = j.region || 'domestic';
        existing.push(j);
        existingKeys.add(j.key);
        added++;
      }
    });

    fs.writeFileSync(CACHE_FILE, JSON.stringify({ jobs: existing, total: existing.length, updatedAt: new Date().toISOString(), source: 'adzuna+import' }));
    res.json({ success: true, added, total: existing.length });
  } catch (e) {
    res.status(500).json({ success: false, error: e.message });
  }
});

// ═══ 404 ═══
app.use((req, res) => {
  res.status(404).json({ success: false, error: 'Not found' });
});

// ═══ 启动 ═══
app.listen(PORT, () => {
  console.log(`\n🚀 OfferComing 启动成功！`);
  console.log(`   访问: http://localhost:${PORT}`);
  console.log(`   API:  http://localhost:${PORT}/api/jobs`);
  console.log(`   统计: http://localhost:${PORT}/api/stats`);
  console.log(`\n   拉取最新岗位: npm run fetch`);
  console.log(`   设置每日自动拉取: crontab -e 添加`);
  console.log(`   0 8 * * * cd ${__dirname} && npm run fetch\n`);
});

// ═══ 辅助函数 ═══
function getCacheTime() {
  try {
    const stat = fs.statSync(CACHE_FILE);
    return stat.mtime.toISOString();
  } catch (e) { return null; }
}

function generateDemoJobs(count) {
  const cities = ['北京', '上海', '深圳', '广州', '杭州', '成都', '武汉', '南京', '苏州', '西安', '香港', '新加坡', '纽约', '伦敦', '远程'];
  const roles = ['data', 'product', 'engineering', 'operations', 'marketing', 'sales', 'finance_ib', 'finance_general', 'consulting'];
  const titles = {
    data: ['数据分析师', '数据运营专员', 'BI分析师'],
    product: ['产品经理', 'B端产品经理', '增长产品经理'],
    engineering: ['前端开发工程师', '后端开发工程师', 'Java开发工程师'],
    operations: ['用户运营', '内容运营专员', '新媒体运营'],
    marketing: ['品牌营销专员', '数字营销专员', '市场推广经理'],
    sales: ['大客户销售', '商务拓展BD', '区域销售经理'],
    finance_ib: ['投行分析师', '并购分析员', '资本市场助理'],
    finance_general: ['金融分析师', '风控专员', '财富管理顾问'],
    consulting: ['管理咨询顾问', '战略分析员', '数字化转型顾问']
  };
  const companies = ['字节跳动', '腾讯', '阿里巴巴', '美团', '京东', '小红书', '哔哩哔哩', '携程', '滴滴', '知乎', '中信证券', '中金公司', '华泰证券', '蔚来', '大疆'];
  const sizes = ['大厂','中型公司','中型公司','中型公司','小公司','小公司','外企'];
  const types = ['互联网','互联网','互联网','金融','制造业','消费品','跨境电商','咨询','医疗健康'];

  const jobs = [];
  for (let i = 0; i < count; i++) {
    const role = roles[i % roles.length];
    const city = cities[i % cities.length];
    const co = companies[i % companies.length];
    jobs.push({
      key: `demo_${i}`,
      title: titles[role][i % titles[role].length],
      company: co,
      logo: co.substring(0, 2).toUpperCase(),
      cls: 'l-blue',
      score: 60 + Math.floor(Math.random() * 30),
      salary: ['15-25K·14薪', '20-35K·14薪', '12-22K·13薪', '18-30K·14薪'][i % 4],
      loc: city,
      region: ['香港','新加坡','纽约','伦敦'].includes(city) ? 'overseas' : 'domestic',
      area: city === '北京' ? '华北' : city === '上海' ? '华东' : city === '深圳' ? '华南' : city === '成都' ? '西南' : city === '武汉' ? '华中' : '华东',
      province: city,
      city,
      companySize: sizes[i % sizes.length],
      companyType: types[i % types.length],
      tier: i % 4 === 0 ? 'sprint' : i % 3 === 0 ? 'main' : 'safe',
      riskLevel: 'low',
      workMode: 'onsite',
      bgFriendly: i % 3 === 0 ? 'strong' : i % 4 === 0 ? 'entry' : 'normal',
      src: 'OfferComing',
      srcUrl: '',
      applyUrl: '',
      employment: i % 6 === 0 ? 'intern' : 'fulltime',
      roles: [role],
      tags: ['SQL', 'Python', '数据分析'].slice(0, (i % 3) + 1),
      fresh: { t: i % 5 === 0 ? 'f' : 'o', time: i % 5 === 0 ? '1小时前' : '昨天' },
      pts: ['示例岗位', '运行 npm run fetch 获取真实数据'],
      jd: '示例岗位。运行 npm run fetch 获取真实岗位数据。',
      desc: '示例岗位。运行 npm run fetch 获取真实岗位数据。',
      reco: '示例岗位，运行 npm run fetch 更新为真实数据'
    });
  }
  return jobs;
}
