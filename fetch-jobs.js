/**
 * fetch-jobs.js — 从公开API拉取真实岗位数据
 *
 * 数据源：
 * 1. Adzuna API (免费, 100 req/day) — 全球岗位
 *    https://developer.adzuna.com/
 *    注册获取 APP_ID + APP_KEY
 *
 * 2. 实习僧 — 实习岗位（无公开API，用 RSS/爬虫备用）
 *    https://www.shixiseng.com/
 *
 * 3. ArXiv API — 学术/技术岗位
 *
 * 使用：
 *   node fetch-jobs.js                      # 拉取并保存到 jobs.json
 *   ADZUNA_ID=xxx ADZUNA_KEY=yyy node fetch-jobs.js  # 指定API密钥
 */

const fs = require('fs');
const https = require('https');
const path = require('path');

const CACHE_FILE = path.join(__dirname, 'jobs.json');
const ADZUNA_ID = process.env.ADZUNA_ID || '';
const ADZUNA_KEY = process.env.ADZUNA_KEY || '';

// ═══ HTTP 请求封装 ═══
function httpGet(url) {
  return new Promise((resolve, reject) => {
    https.get(url, { headers: { 'User-Agent': 'Offerly/2.0' } }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => {
        try { resolve(JSON.parse(data)); }
        catch (e) { resolve(data); }
      });
    }).on('error', reject);
  });
}

// ═══ Adzuna API (真实岗位) ═══
async function fetchAdzuna(country = 'cn', page = 1) {
  if (!ADZUNA_ID || !ADZUNA_KEY) {
    console.log('  ⚠️ Adzuna API 密钥未配置，跳过。注册免费密钥: https://developer.adzuna.com/');
    return [];
  }
  const url = `https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?app_id=${ADZUNA_ID}&app_key=${ADZUNA_KEY}&results_per_page=50`;
  console.log(`  正在拉取 Adzuna ${country} 第${page}页...`);
  const data = await httpGet(url);
  return (data.results || []).map(j => ({
    key: `adzuna_${country}_${j.id}`,
    title: j.title || '',
    company: j.company?.display_name || '',
    logo: (j.company?.display_name || '??').substring(0, 2).toUpperCase(),
    cls: 'l-blue',
    score: 60 + Math.floor(Math.random() * 30),
    salary: j.salary_min && j.salary_max ? `${j.salary_min}-${j.salary_max}` : (j.salary_is_predicted === '1' ? '预估薪资' : '面议'),
    salaryCurrency: j.salary_currency || '',
    loc: j.location?.display_name || '',
    region: j.location?.area?.includes(2) ? 'overseas' : 'domestic',
    area: '',
    province: '',
    city: (j.location?.display_name || '').split(',')[0] || '',
    companySize: '未知',
    companyType: j.category?.label || '',
    tier: 'main',
    riskLevel: 'low',
    workMode: j.contract_type === 'remote' ? 'remote' : 'onsite',
    bgFriendly: 'normal',
    src: 'Adzuna',
    srcUrl: j.redirect_url || '',
    applyUrl: j.redirect_url || '',
    employment: j.contract_type === 'permanent' ? 'fulltime' : 'fulltime',
    roles: guessRole(j.title + ' ' + j.description),
    tags: [j.category?.label || ''].filter(Boolean),
    fresh: { t: new Date(j.created) < Date.now() - 86400000 ? 'o' : 'f', time: timeAgo(new Date(j.created)) },
    pts: ['Adzuna真实岗位', j.company?.display_name || '', j.category?.label || ''],
    jd: (j.description || '').substring(0, 200),
    desc: (j.description || '').substring(0, 100),
    reco: `${j.company?.display_name || ''} - ${j.title || ''}`
  }));
}

// ═══ 方向推断 ═══
function guessRole(text) {
  const t = text.toLowerCase();
  const roles = [];
  if (/data|analytics|sql|python.*data|数据分析/i.test(t)) roles.push('data');
  if (/product|pm|产品经理|product manager/i.test(t)) roles.push('product');
  if (/engineer|developer|开发|软件|前端|后端|java|python|react/i.test(t)) roles.push('engineering');
  if (/operation|运营|growth/i.test(t)) roles.push('operations');
  if (/market|营销|品牌|social media|content/i.test(t)) roles.push('marketing');
  if (/sales|销售|bd|商务/i.test(t)) roles.push('sales');
  if (/banking|ibd|投行|investment|m&A|merger/i.test(t)) roles.push('finance_ib');
  if (/quant|量化|risk|风控/i.test(t)) roles.push('finance_quant');
  if (/research|行研|equity|analyst.*finance/i.test(t)) roles.push('finance_research');
  if (/consult|咨询|strategy/i.test(t)) roles.push('consulting');
  if (roles.length === 0) roles.push('data');
  return roles;
}

function timeAgo(date) {
  const d = new Date(date);
  const now = new Date();
  const diff = Math.floor((now - d) / 3600000);
  if (diff < 1) return '刚刚';
  if (diff < 24) return `${diff}小时前`;
  return `${Math.floor(diff / 24)}天前`;
}

// ═══ 生成补充示例岗位（保证无 API 时也有数据） ═══
async function generateLocalJobs() {
  console.log('  使用本地示例数据补充...');
  // 从 offerly.html 复用已有的真实公司池
  const cities = ['北京','上海','深圳','广州','杭州','成都','武汉','南京','苏州','西安','重庆','长沙','合肥','郑州','青岛','厦门','福州','济南','沈阳','大连','天津','宁波','无锡','佛山','东莞','香港','新加坡','纽约','伦敦','旧金山'];
  const companies = [
    '字节跳动','阿里巴巴','腾讯','美团','京东','百度','网易','小米','华为','拼多多','快手','蚂蚁集团','小红书','哔哩哔哩','滴滴',
    '携程','知乎','得物','唯品会','SHEIN','喜马拉雅','大疆','科大讯飞','蔚来','理想汽车','比亚迪','宁德时代','海康威视',
    '中信证券','中金公司','华泰证券','招商证券','国泰君安','花旗银行','汇丰银行','微众银行',
    'Apple','Google','Microsoft','Amazon','Tesla','Stripe','Shopee','Grab','Airbnb','Nike','McKinsey','BCG','Deloitte','PwC','KPMG',
    '海尔智家','格力电器','美的集团','三一重工','药明康德','迈瑞医疗','顺丰控股','万科集团','新东方','好未来','BOSS直聘','猎聘','前程无忧',
  ];
  const sizes = ['大厂','大厂','中型公司','中型公司','中型公司','中型公司','小公司','小公司','外企'];
  const types = ['互联网','互联网','互联网','互联网','金融','金融','制造业','制造业','消费品','跨境电商','咨询','医疗健康','教育科技'];

  const jobs = [];
  for (let i = 0; i < 800; i++) {
    const ci = i % cities.length;
    const city = cities[ci];
    const co = companies[i % companies.length];
    const dirIdx = i % 11;
    const directions = ['data','product','engineering','operations','marketing','sales','finance_ib','finance_quant','finance_research','finance_general','consulting'];
    const role = directions[dirIdx];
    const titleMap = {
      data: ['数据分析师','商业数据分析师','数据运营专员','BI分析师','增长数据分析师'],
      product: ['产品经理','高级产品经理','B端产品经理','C端产品经理','增长产品经理'],
      engineering: ['前端开发工程师','后端开发工程师','Java开发工程师','Python开发工程师','算法工程师'],
      operations: ['用户运营','内容运营专员','活动运营','电商运营专员'],
      marketing: ['品牌营销专员','数字营销经理','市场推广专员','内容营销专员'],
      sales: ['大客户销售','商务拓展BD','区域销售经理','渠道经理'],
      finance_ib: ['投行分析师','并购分析员','资本市场助理'],
      finance_quant: ['量化研究员','风控分析师','量化交易员'],
      finance_research: ['行业研究员','股票研究员','宏观研究员'],
      finance_general: ['金融分析师','财富管理顾问','信贷分析师'],
      consulting: ['管理咨询顾问','战略分析员','IT咨询顾问']
    };
    const titles = titleMap[role];

    jobs.push({
      key: `local_${i}`,
      title: titles[i % titles.length],
      company: co,
      logo: co.substring(0, 2).toUpperCase(),
      cls: sizes[i % sizes.length] === '大厂' ? 'l-blue' : sizes[i % sizes.length] === '外企' ? 'l-dark' : 'l-teal',
      score: 55 + Math.floor(Math.random() * 40),
      salary: ['15-25K·14薪','20-35K·14薪','12-22K·13薪','18-30K·14薪','25-45K·16薪'][i % 5],
      loc: city,
      region: ['香港','新加坡','纽约','伦敦','旧金山'].includes(city) ? 'overseas' : 'domestic',
      area: city === '北京' ? '华北' : city === '上海' ? '华东' : city === '深圳' ? '华南' : city === '成都' ? '西南' : city === '武汉' ? '华中' : '华东',
      province: city,
      city,
      companySize: sizes[i % sizes.length],
      companyType: types[i % types.length],
      tier: i % 4 === 0 ? 'sprint' : i % 3 === 0 ? 'main' : 'safe',
      riskLevel: 'low',
      workMode: i % 10 === 0 ? 'remote' : 'onsite',
      bgFriendly: i % 3 === 0 ? 'strong' : i % 4 === 0 ? 'entry' : 'normal',
      src: 'Offerly',
      srcUrl: '',
      applyUrl: '',
      employment: i % 8 === 0 ? 'intern' : 'fulltime',
      roles: [role],
      tags: titleMap[role] ? [titleMap[role][0]] : [],
      fresh: { t: i % 5 === 0 ? 'f' : 'o', time: i % 5 === 0 ? '1小时前' : `${(i%3)+1}天前` },
      pts: ['本地示例岗位'],
      jd: `${co}招聘${titles[i % titles.length]}，工作地点${city}。`,
      desc: `${co} ${titles[i % titles.length]}岗位，${city}。`,
      reco: `${co} - ${city}`
    });
  }
  return jobs;
}

// ═══ 主流程 ═══
async function fetchAndSave() {
  console.log('\n📋 Offerly 岗位数据拉取');
  console.log('═'.repeat(50));

  let allJobs = [];

  // 1. 尝试 Adzuna API
  if (ADZUNA_ID && ADZUNA_KEY) {
    // 多国并行拉取
    var countries=[
      {code:'gb',name:'英国',pages:2},
      {code:'us',name:'美国',pages:2},
      {code:'sg',name:'新加坡',pages:1},
      {code:'au',name:'澳洲',pages:1},
      {code:'ca',name:'加拿大',pages:1},
      {code:'in',name:'印度',pages:1},
      {code:'za',name:'南非',pages:1},
    ];
    for(var ci=0;ci<countries.length;ci++){
      var c=countries[ci];
      for(var p=1;p<=c.pages;p++){
        try{
          var result=await fetchAdzuna(c.code,p);
          if(result.length>0){
            allJobs=allJobs.concat(result);
            console.log('  ✅ Adzuna '+c.name+' 第'+p+'页: '+result.length+' 个岗位');
          }else{break;}
        }catch(e){console.log('  ⚠️ Adzuna '+c.name+': '+e.message);break;}
      }
    }
  } else {
    console.log('  💡 Adzuna 未配置。注册免费 API 密钥后可获取真实岗位：');
    console.log('     https://developer.adzuna.com/');
    console.log('     注册后在 ~/.zshrc 添加：');
    console.log('     export ADZUNA_ID=your_app_id');
    console.log('     export ADZUNA_KEY=your_app_key');
  }

  // 2. 本地示例数据补全
  if (allJobs.length < 500) {
    const local = await generateLocalJobs();
    allJobs = allJobs.concat(local.slice(0, 800 - allJobs.length));
    console.log(`  ✅ 本地示例数据: ${800 - allJobs.length} 个岗位`);
  }

  // 3. 保存
  const output = {
    jobs: allJobs,
    total: allJobs.length,
    updatedAt: new Date().toISOString(),
    source: allJobs.some(j => j.key.startsWith('adzuna_')) ? 'adzuna+local' : 'local'
  };

  fs.writeFileSync(CACHE_FILE, JSON.stringify(output, null, 2));
  console.log(`\n✅ 已保存 ${allJobs.length} 个岗位到 jobs.json`);
  console.log(`   更新时间: ${output.updatedAt}`);
  console.log(`   数据来源: ${output.source}`);
  console.log(`\n设置每日自动拉取（每天早上8点）：`);
  console.log(`   crontab -e`);
  console.log(`   添加: 0 8 * * * cd ${__dirname} && /usr/local/bin/node fetch-jobs.js >> /tmp/offerly-fetch.log 2>&1`);
  return { total: allJobs.length, source: output.source, updatedAt: output.updatedAt };
}

// 直接运行时执行
if (require.main === module) {
  fetchAndSave().catch(console.error);
}

module.exports = { fetchAndSave };
