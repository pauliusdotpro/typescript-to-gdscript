const ts=require('ROOT/typescript-to-gdscript/node_modules/typescript-6');
const fs=require('fs'),path=require('path');
const S=ts.SyntaxKind;
const GLOB=new Set(['Map','Set','WeakMap','WeakSet','WeakRef','Proxy','Reflect','Symbol','Promise','RegExp','Date','Intl','BigInt','Math','JSON','Object','Array','Number','String','Error','TypeError','RangeError','Uint8Array','Uint16Array','Int16Array','Int32Array','Uint32Array','Float32Array','Float64Array','BigInt64Array','BigUint64Array','ArrayBuffer','SharedArrayBuffer','DataView','Atomics','Function','eval','globalThis','window','document','process','Buffer','crypto','setTimeout','clearTimeout','queueMicrotask','structuredClone','TextEncoder','TextDecoder','URL','fetch','atob','btoa','console','performance','arguments','require','Iterator']);
const HARD=new Set(['Proxy','Reflect','WeakMap','WeakSet','eval','Function','Atomics','SharedArrayBuffer','ArrayBuffer','DataView','BigInt64Array']);
function resolve(from,spec){if(!spec.startsWith('.'))return null;const b=path.resolve(path.dirname(from),spec);for(const c of [b,b.replace(/\.js$/,'.ts'),b+'.js',b+'.mjs',b+'.ts',b+'/index.js',b+'/index.ts'])if(fs.existsSync(c)&&fs.statSync(c).isFile())return c;return null}
function scan(entry){const seen=new Set(),q=[path.resolve(entry)],c={},g={},ext=new Set();let bytes=0,lines=0,topFn=0;
 const inc=(k)=>c[k]=(c[k]||0)+1;
 while(q.length){const f=q.pop();if(seen.has(f))continue;seen.add(f);const t=fs.readFileSync(f,'utf8');bytes+=t.length;lines+=t.split('\n').length;
  const sf=ts.createSourceFile(f,t,ts.ScriptTarget.Latest,true,/\.ts$/.test(f)?ts.ScriptKind.TS:ts.ScriptKind.JS);
  const scopes=[];
  const stmt=(n)=>{let p=n.parent;while(ts.isParenthesizedExpression(p))p=p.parent;return ts.isExpressionStatement(p)||(ts.isForStatement(p)&&(p.incrementor===n||p.initializer===n))};
  (function v(n,fnDepth){
   if((ts.isImportDeclaration(n)||ts.isExportDeclaration(n))&&n.moduleSpecifier&&!(n.importClause&&n.importClause.isTypeOnly)&&!n.isTypeOnly){const r=resolve(f,n.moduleSpecifier.text);if(r)q.push(r);else ext.add(n.moduleSpecifier.text)}
   if(ts.isTypeNode(n)&&!ts.isExpressionWithTypeArguments(n)||ts.isInterfaceDeclaration(n)||ts.isTypeAliasDeclaration(n))return;
   const k=n.kind;
   if(ts.isObjectBindingPattern(n)||ts.isArrayBindingPattern(n))inc('destructuring');
   if(ts.isSpreadElement(n)||ts.isSpreadAssignment(n))inc('spread');
   if(n.questionDotToken&&(ts.isPropertyAccessExpression(n)||ts.isElementAccessExpression(n)||ts.isCallExpression(n)))inc('?.');
   if(ts.isBinaryExpression(n)){const o=n.operatorToken.kind;if(o===S.QuestionQuestionToken)inc('??');if([S.QuestionQuestionEqualsToken,S.BarBarEqualsToken,S.AmpersandAmpersandEqualsToken].includes(o))inc('??=,||=,&&=');if(o===S.GreaterThanGreaterThanGreaterThanToken||o===S.GreaterThanGreaterThanGreaterThanEqualsToken)inc('>>>');if(o===S.CommaToken&&!(ts.isForStatement(n.parent)))inc('comma');if(o>=S.FirstAssignment&&o<=S.LastAssignment&&!stmt(n)&&!(ts.isBinaryExpression(n.parent)&&n.parent.operatorToken.kind===S.CommaToken))inc('assign as value');if(o===S.InstanceOfKeyword)inc('instanceof');if(o===S.InKeyword)inc('in');if((o===S.BarBarToken)&&!ts.isIfStatement(n.parent)&&!ts.isBinaryExpression(n.parent)&&!ts.isPrefixUnaryExpression(n.parent))inc('|| maybe value')}
   if((ts.isPostfixUnaryExpression(n)||(ts.isPrefixUnaryExpression(n)&&(n.operator===S.PlusPlusToken||n.operator===S.MinusMinusToken)))&&!stmt(n))inc('++ as value');
   if(n.asteriskToken)inc('generator'); if(n.modifiers&&n.modifiers.some(m=>m.kind===S.AsyncKeyword))inc('async');
   if(ts.isAwaitExpression(n))inc('await');
   if(ts.isClassLike(n))inc('class'); if(ts.isThrowStatement(n))inc('throw'); if(ts.isTryStatement(n))inc('try');
   if(ts.isDeleteExpression(n))inc('delete');
   if(ts.isRegularExpressionLiteral(n))inc('regex'); if(ts.isBigIntLiteral(n))inc('bigint');
   if(ts.isForInStatement(n))inc('for-in'); if(ts.isLabeledStatement(n))inc('label'); if(ts.isDoStatement(n))inc('do-while'); if(ts.isTypeOfExpression(n))inc('typeof');
   if(ts.isTaggedTemplateExpression(n))inc('tagged tpl');
   if(ts.isObjectLiteralExpression(n))for(const p of n.properties){if(ts.isGetAccessor(p)||ts.isSetAccessor(p))inc('obj getter');if(ts.isMethodDeclaration(p))inc('obj method')}
   if(ts.isPropertyAccessExpression(n)&&n.name.text==='prototype')inc('.prototype');
   if(ts.isPropertyAccessExpression(n)&&ts.isIdentifier(n.expression)&&n.expression.text==='Object'&&/define|getOwn|Prototype|create|freeze|setP/.test(n.name.text))inc('Object.'+n.name.text);
   if(ts.isPropertyAccessExpression(n)&&/^(call|apply|bind)$/.test(n.name.text))inc('.call/apply/bind');
   if(n.kind===S.ThisKeyword){let p=n.parent;while(p&&!(ts.isFunctionDeclaration(p)||ts.isFunctionExpression(p)||ts.isClassLike(p)||ts.isObjectLiteralExpression(p)&&true))p=p.parent;if(p&&!ts.isClassLike(p)&&!(ts.isFunctionExpression(p)&&ts.isClassLike(p.parent)))inc('dynamic this')}
   if(ts.isIdentifier(n)&&GLOB.has(n.text)&&!(ts.isPropertyAccessExpression(n.parent)&&n.parent.name===n)&&!(ts.isPropertyAssignment(n.parent)&&n.parent.name===n))g[n.text]=(g[n.text]||0)+1;
   if((ts.isFunctionDeclaration(n))&&fnDepth>0)inc('nested function');
   const isF=ts.isFunctionLike(n);ts.forEachChild(n,m=>v(m,fnDepth+(isF?1:0)));
   // captured mutation: assignment to identifier declared by let in an outer function
   if(isF&&n.body){const own=new Set();(function d(m,top){if(!top&&ts.isFunctionLike(m))return;if((ts.isVariableDeclaration(m)||ts.isParameter(m))&&ts.isIdentifier(m.name))own.add(m.name.text);ts.forEachChild(m,x=>d(x,false))})(n,true);
     const outer=new Set();let p=n.parent;while(p){if(ts.isFunctionLike(p)){(function d(m,top){if(!top&&ts.isFunctionLike(m))return;if((ts.isVariableDeclaration(m)||ts.isParameter(m))&&ts.isIdentifier(m.name))outer.add(m.name.text);ts.forEachChild(m,x=>d(x,false))})(p,true)}p=p.parent}
     const chk=(id)=>{if(ts.isIdentifier(id)&&!own.has(id.text)&&outer.has(id.text))inc('captured local reassigned')};
     (function d(m){if(m!==n&&ts.isFunctionLike(m))return;if(ts.isBinaryExpression(m)&&m.operatorToken.kind>=S.FirstAssignment&&m.operatorToken.kind<=S.LastAssignment)chk(m.left);if(ts.isPostfixUnaryExpression(m)||ts.isPrefixUnaryExpression(m)&&(m.operator===S.PlusPlusToken||m.operator===S.MinusMinusToken))chk(m.operand);ts.forEachChild(m,d)})(n)}
  })(sf,0)}
 return {files:seen.size,lines,kb:Math.round(bytes/1024),ext:[...ext],syntax:c,globals:g}}
for(const e of process.argv.slice(2)){const r=scan(e);console.log('## '+e+` files=${r.files} lines=${r.lines} ${r.kb}KB ext=${r.ext}`);console.log('  syntax: '+Object.entries(r.syntax).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+':'+v).join(', '));console.log('  globals: '+Object.entries(r.globals).sort((a,b)=>b[1]-a[1]).map(([k,v])=>k+':'+v).join(', '))}
