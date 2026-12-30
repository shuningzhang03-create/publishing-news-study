export const CATEGORIES = ['全部', '出版政策', '编辑实务', '数字出版', '版权保护', '阅读推广', '产业发展', '文化与时政'];
export const RULES = [
  ['版权保护', /版权|著作权|侵权|盗版|扫黄打非/, ['著作权法', '出版法规'], ['版权保护', '权利边界']],
  ['数字出版', /数字|人工智能|网络|游戏|融合|智能/, ['数字出版概论', '出版经营管理'], ['数字出版', '融合发展']],
  ['阅读推广', /阅读|读书|书香|农家书屋|图书馆/, ['阅读学', '出版发行学'], ['全民阅读', '公共文化服务']],
  ['编辑实务', /编辑|选题|审读|质量|教材|编校|图书奖/, ['编辑学概论', '图书编辑实务'], ['内容质量', '选题策划']],
  ['出版政策', /办法|规定|通知|许可|审批|管理|公示|监管/, ['出版法规', '出版学概论'], ['出版管理', '行业规范']],
  ['产业发展', /出版|书展|印刷|发行|书店|期刊|报刊|图书/, ['出版学概论', '出版经营管理'], ['出版产业', '社会效益']],
];
export function classify(title) {
  const rule = RULES.find(([, pattern]) => pattern.test(title));
  return { category: rule?.[0] || '文化与时政', related_courses: rule?.[2] || ['出版学概论', '出版职业伦理'], learning_tags: rule?.[3] || ['文化传播', '媒介素养'] };
}
export function preview(news) {
  return { ...classify(news.title), method: '标题关键词匹配 · 非 AI 结论', reading_questions: ['原文明确报道了哪些主体、行动和时间？', '哪些内容能与出版课程联系，哪些联系仍需验证？', '作为出版专业学生，你会提出什么讨论问题？'] };
}
export function gradeQuiz(quiz, answers) {
  if (!Array.isArray(answers) || answers.length !== quiz.length || answers.some(a => !['A','B','C','D'].includes(a))) {
    throw Object.assign(new Error('请完成全部题目后提交'), {status:400});
  }
  const details = quiz.map((q,i) => ({ question:q.question, selected:answers[i], answer:q.answer, options:q.options, correct:answers[i]===q.answer, explanation:q.explanation, knowledge_point:q.knowledge_point }));
  const correct_count=details.filter(d=>d.correct).length;
  const weak_points=[...new Set(details.filter(d=>!d.correct).map(d=>d.knowledge_point))];
  return {score:Math.round(correct_count/quiz.length*100),correct_count,total:quiz.length,details,weak_points,recommended_next_topics:weak_points.length?weak_points:['选题策划与社会效益','出版职业伦理']};
}
export function validateMaterial(m, sourceContent) {
  const fail=()=>{throw new Error('AI 返回的学习材料不完整，请重试');};
  if(!m || typeof m.event_summary!=='string' || !m.event_summary.trim()) fail();
  for(const field of ['key_facts','logic_chain','discussion_questions']) {
    if(!Array.isArray(m[field]) || !m[field].length || m[field].some(s=>typeof s!=='string'||!s.trim())) fail();
  }
  for (const [field, keys] of [['concepts',['name','simple_explanation','news_context','common_misunderstanding']],['course_mapping',['course','chapter']],['impact_analysis',['subject','impact']],['fact_analysis',['type','content','evidence']]]) {
    if(!Array.isArray(m[field]) || !m[field].length || m[field].some(v=>!v||keys.some(k=>typeof v[k]!=='string'))) fail();
  }
  if(m.course_mapping.some(c=>!Array.isArray(c.knowledge_points)||c.knowledge_points.some(p=>typeof p!=='string'))) fail();
  if(m.fact_analysis.some(f=>!['事实','政策表述','教学推导','待验证'].includes(f.type))) fail();
  m.fact_analysis=m.fact_analysis.map(f=>({...f,evidence_verified:!!f.evidence.trim()&&sourceContent.includes(f.evidence.trim())}));
  if(!Array.isArray(m.quiz)||m.quiz.length!==5||m.quiz.some(q=>!q||typeof q.question!=='string'||!q.question.trim()||!Array.isArray(q.options)||q.options.length!==4||q.options.some(s=>typeof s!=='string'||s.trim().length<2)||!['A','B','C','D'].includes(q.answer)||typeof q.explanation!=='string'||typeof q.knowledge_point!=='string')) fail();
  return m;
}
