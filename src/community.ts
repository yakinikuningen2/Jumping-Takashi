import './community.css';
import {analyzeCourse,courseFingerprint,courseStage,escapeHtml,type CourseData} from './course-schema';
import type {DynamicRules} from './dynamic';
import {CourseEditor,DraftStore,GIMMICK_TOOLS,moveGimmicks,removeGimmicks,type CourseDraft,type GimmickTool} from './course-drafts';
import {CommunityApi,courseShareText,courseUrl,type OnlineCourse,type CourseQuery,type CourseSort} from './community-api';
import {courseThumbnail} from './course-thumbnail';
import type {GameState,Stage} from './game';
import type {StorageLike} from './save';

export interface CoursePlay {
  stage:Stage;title:string;author?:string;kind:'test'|'published';
  start:()=>Promise<string|null>;finish:(state:GameState,choices:number[],ticket:string|null)=>Promise<void>;back:()=>void;
  like?:()=>Promise<void>;share?:()=>void;
}
interface HubPorts {root:HTMLElement;storage:StorageLike;show:(editor:boolean)=>void;preview:(stage:Stage,range:[number,number])=>void;pick:(callback:((position:number)=>void)|null,range?:[number,number])=>void;play:(context:CoursePlay)=>void;home:()=>void;notice:(message:string)=>void}
const E=escapeHtml;
export class CourseHub {
  readonly api:CommunityApi;
  private drafts:DraftStore;
  private editor:CourseEditor|null=null;
  private view:'editor'|'browse'|'mine'|'account'|'detail'='mine';
  private tab=0;private turn=0;private tool:GimmickTool='select';private position=0;private warpFrom:number|null=null;private moveFrom:number|null=null;private value=3;
  private page=0;private mineTab:'drafts'|'published'='drafts';private query:CourseQuery={search:'',sort:'newest',page:0,unplayed:false};
  private courses:OnlineCourse[]=[];private total=0;private pending=false;private loadId=0;private message='';
  constructor(private ports:HubPorts){this.drafts=new DraftStore(ports.storage);this.api=new CommunityApi(ports.storage);this.api.onChange=()=>{if(!ports.root.hidden){if(this.view==='editor')this.renderEditor(false);else if(this.view==='account')this.account();else this.renderTop();}};}
  private get root():HTMLElement{return this.ports.root;}
  private get size():number{return innerWidth<700||innerHeight<500?2:6;}
  private el<T extends HTMLElement=HTMLElement>(id:string):T{return this.root.querySelector('#'+id) as T;}
  private action(id:string,fn:()=>void|Promise<void>):void {const element=this.el(id);if(element)element.onclick=()=>{void Promise.resolve().then(fn).catch(error=>this.error(error));};}
  private error(error:unknown):void {this.message=error instanceof Error?error.message:'操作できませんでした。';const host=this.el('hub-message');if(host)host.textContent=this.message;else this.ports.notice(this.message);}
  private shell(title:string,content:string,editor=false):void {
    this.ports.show(editor);this.root.hidden=false;
    this.root.innerHTML=`<div class="hub-top"><h2>${E(title)}</h2><div><button class="secondary" id="hub-mine">マイコース</button><button class="secondary" id="hub-account">${this.api.user?'アカウント':'ログイン'}</button></div></div>${content}<p id="hub-message" role="status">${E(this.message)}</p>`;
    this.action('hub-mine',()=>this.openMine());this.action('hub-account',async()=>{this.account();await this.api.account();this.account();});
  }
  private renderTop():void {const label=this.el('hub-account');if(label)label.textContent=this.api.user?'アカウント':'ログイン';}
  close():void {this.loadId++;this.root.hidden=true;this.ports.pick(null);}
  openEditor(draft?:CourseDraft):void {this.view='editor';this.editor=new CourseEditor(draft??this.drafts.create());this.tab=0;this.turn=0;this.position=0;this.warpFrom=null;this.moveFrom=null;this.message='';this.renderEditor();}
  private save():void {if(this.editor)this.drafts.save(this.editor.draft);}
  private change(fn:(course:CourseData)=>void):void {if(!this.editor)return;this.editor.edit(fn);this.message='';this.renderEditor();}
  private renderEditor(preview=true):void {
    if(!this.editor)return;const model=this.editor,data=model.draft.data;
    this.shell('コースをつくる',`<div class="editor-tabs" role="tablist">${['コース','ジャンプ','配置','投稿','動く'].map((label,index)=>`<button role="tab" aria-selected="${this.tab===index}" data-editor-tab="${index}">${label}</button>`).join('')}</div><div id="editor-body" class="editor-body"></div><div class="editor-actions"><button class="secondary" id="editor-undo" ${model.canUndo?'':'disabled'}>元に戻す</button><button class="secondary" id="draft-save">下書き保存</button><button class="primary" id="test-course">テストプレイ</button></div>`,true);
    this.root.querySelectorAll<HTMLButtonElement>('[data-editor-tab]').forEach(button=>button.onclick=()=>{this.tab=Number(button.dataset.editorTab);this.message='';this.renderEditor(false);});
    const body=this.el('editor-body');
    body.dataset.tab=String(this.tab);
    if(this.tab===0){
      body.innerHTML=`<label class="wide">コース名<input id="course-name" maxlength="40" value="${E(data.name)}"></label><label class="wide">説明<textarea id="course-description" maxlength="240" rows="2">${E(data.description)}</textarea></label><div class="editor-three"><label>最小座標<input id="course-min" type="number" min="-64" max="0" value="${data.min}"></label><label>長さ<input id="course-length" type="number" min="1" max="128" value="${data.max-data.min}"></label><label>ゴール<input id="course-goal" type="number" value="${data.goal}"></label></div>`;
      this.el<HTMLInputElement>('course-name').onchange=e=>this.tryEdit(c=>{c.name=(e.target as HTMLInputElement).value;});
      this.el<HTMLTextAreaElement>('course-description').onchange=e=>this.tryEdit(c=>{c.description=(e.target as HTMLTextAreaElement).value;});
      for(const field of ['min','goal'] as const)this.el<HTMLInputElement>('course-'+field).onchange=e=>this.tryEdit(c=>{c[field]=Number((e.target as HTMLInputElement).value);});
      this.el<HTMLInputElement>('course-length').onchange=e=>this.tryEdit(c=>{c.max=c.min+Number((e.target as HTMLInputElement).value);});
    }else if(this.tab===1){
      this.turn=Math.min(this.turn,data.turns.length-1);
      body.innerHTML=`<div class="editor-two"><label>ジャンプ回数<input id="course-turns" type="number" min="2" max="8" value="${data.turns.length}"></label><label>各回の選択肢<select id="course-choices">${[2,3,4].map(n=>`<option ${data.turns[0].length===n?'selected':''}>${n}</option>`).join('')}</select></label></div><div class="turn-editor"><div class="hub-pager"><button class="secondary" id="turn-prev" ${this.turn?'':'disabled'}>前へ</button><b>${this.turn+1} / ${data.turns.length}回目</b><button class="secondary" id="turn-next" ${this.turn<data.turns.length-1?'':'disabled'}>次へ</button></div><div class="jump-inputs">${data.turns[this.turn].map((n,i)=>`<label>${String.fromCharCode(65+i)}<input aria-label="${this.turn+1}回目 ${String.fromCharCode(65+i)}" data-jump-index="${i}" type="number" min="-24" max="24" value="${n}"></label>`).join('')}</div></div>`;
      this.el<HTMLInputElement>('course-turns').onchange=e=>this.tryEdit(c=>{const length=Number((e.target as HTMLInputElement).value);if(!Number.isInteger(length)||length<2||length>8)throw Error('ジャンプは2〜8回です。');while(c.turns.length<length)c.turns.push([...c.turns.at(-1)!]);c.turns=c.turns.slice(0,length);});
      this.el<HTMLSelectElement>('course-choices').onchange=e=>this.tryEdit(c=>{const count=Number((e.target as HTMLSelectElement).value);c.turns=c.turns.map(row=>{const result=row.slice(0,count);for(let n=1;result.length<count;n++)if(!result.includes(n))result.push(n);return result;});});
      this.action('turn-prev',()=>{this.turn--;this.renderEditor(false);});this.action('turn-next',()=>{this.turn++;this.renderEditor(false);});
      this.root.querySelectorAll<HTMLInputElement>('[data-jump-index]').forEach(input=>input.onchange=()=>this.tryEdit(c=>{c.turns[this.turn][Number(input.dataset.jumpIndex)]=Number(input.value);}));
    }else if(this.tab===2){
      body.innerHTML=`<div class="editor-two"><label>配置するもの<select id="gimmick-tool">${GIMMICK_TOOLS.map(tool=>`<option value="${tool.id}" ${this.tool===tool.id?'selected':''}>${tool.label}</option>`).join('')}</select></label><label>ばねの数値<input id="gimmick-value" type="number" min="1" max="9" value="${this.value}"></label></div><div class="editor-two"><label>座標<input id="gimmick-position" type="number" min="${data.min}" max="${data.max}" value="${this.position}"></label><button class="secondary" id="gimmick-apply">配置 / 選択</button></div><div class="object-actions"><button class="secondary" id="gimmick-move">選択マスから移動</button><button class="secondary" id="gimmick-delete">選択マスの仕掛けを削除</button></div><p class="editor-hint">${this.warpFrom!==null?`${this.warpFrom} ↔ 接続先を選択`:this.moveFrom!==null?`${this.moveFrom} → 移動先を選択`:'3D画面の座標をクリック・タップして配置'}</p><p class="selected-objects">${E(this.objectText(data,this.position))}</p>`;
      this.el<HTMLSelectElement>('gimmick-tool').onchange=e=>{this.tool=(e.target as HTMLSelectElement).value as GimmickTool;this.warpFrom=null;this.moveFrom=null;this.renderEditor(false);};
      this.el<HTMLInputElement>('gimmick-value').onchange=e=>{this.value=Number((e.target as HTMLInputElement).value);};
      this.action('gimmick-apply',()=>this.coordinate(Number(this.el<HTMLInputElement>('gimmick-position').value)));
      this.action('gimmick-move',()=>{this.moveFrom=this.position;this.renderEditor(false);});
      this.action('gimmick-delete',()=>this.change(c=>removeGimmicks(c,this.position)));
    }else if(this.tab===4){
      body.innerHTML=`<div class="editor-two"><label>仕掛け<select id="dynamic-kind"><option value="collapse">崩れる足場</option><option value="platform">動く・消える足場</option><option value="hazard">動く障害物・トゲ</option><option value="switch">スイッチ</option><option value="goal">動くゴール</option><option value="choices">次の選択肢</option><option value="companion">連動キャラクター</option></select></label><label>座標<input id="dynamic-position" type="number" value="${this.position}"></label></div><label>座標・選択肢の順序（カンマ区切り）<input id="dynamic-values" value="${this.position}"></label><div class="editor-two"><label>有効の周期（1/0）<input id="dynamic-active" value="1"></label><label>連動ID<input id="dynamic-id" maxlength="16" value=""></label></div><div class="object-actions"><button class="primary" id="dynamic-add">追加・設定</button><button class="secondary" id="dynamic-remove">座標の仕掛けを削除</button><button class="secondary" id="dynamic-clear">すべて削除</button></div><p>座標は3D画面でも選択できます。</p>`;
      this.action('dynamic-add',()=>{
        const kind=this.el<HTMLSelectElement>('dynamic-kind').value,p=Number(this.el<HTMLInputElement>('dynamic-position').value),raw=this.el<HTMLInputElement>('dynamic-values').value.split(',').map(v=>v.trim()),values=raw.map(Number),activeRaw=this.el<HTMLInputElement>('dynamic-active').value.split(',').map(v=>v.trim()),id=this.el<HTMLInputElement>('dynamic-id').value.trim();
        if(raw.some(v=>!v||!Number.isSafeInteger(Number(v)))||activeRaw.some(v=>v!=='0'&&v!=='1'))throw Error('数値と周期を確認してください。');
        this.change(c=>{
          const d:DynamicRules=structuredClone(c.dynamic??{collapsing:[],platforms:[],hazards:[],switches:{},goal:[c.goal],nextChoices:{},companions:[]});
          const next={...d,collapsing:[...d.collapsing],platforms:[...d.platforms],hazards:[...d.hazards],switches:{...d.switches},goal:[...d.goal],nextChoices:{...d.nextChoices},companions:[...d.companions]};
          if(kind==='collapse')next.collapsing.push(p);
          if(kind==='platform'||kind==='hazard'){const cell={positions:values,active:activeRaw.map(v=>v==='1'),...(id?{switchId:id}:{})};(kind==='platform'?next.platforms:next.hazards).push(cell);}
          if(kind==='switch')next.switches[p]=id;
          if(kind==='goal')next.goal=values;
          if(kind==='choices')next.nextChoices[p]=values;
          if(kind==='companion')next.companions.push({start:p,goal:values[0]});
          c.schemaVersion=2;c.dynamic=next;
        });
      });
      this.action('dynamic-remove',()=>{const position=Number(this.el<HTMLInputElement>('dynamic-position').value);this.change(c=>{const d=c.dynamic;if(!d)return;const switches={...d.switches},nextChoices={...d.nextChoices};delete switches[position];delete nextChoices[position];c.dynamic={...d,collapsing:d.collapsing.filter(x=>x!==position),platforms:d.platforms.filter(x=>!x.positions.includes(position)),hazards:d.hazards.filter(x=>!x.positions.includes(position)),switches,nextChoices,companions:d.companions.filter(x=>x.start!==position)};});});
      this.action('dynamic-clear',()=>this.change(c=>{c.schemaVersion=1;delete c.dynamic;}));
    }else{
      body.innerHTML=`<div class="publish-summary"><img src="${courseThumbnail(data)}" alt="コースの配置"><p>${model.cleared?'テストプレイ：クリア済み':'投稿する前にテストプレイでクリアしてください。'}</p><p>${model.draft.sourceId?'更新は新しいバージョンとして公開します。':''}</p><button class="secondary" id="analyze-course">クリア可能性を確認</button><button class="primary" id="publish-course" ${model.cleared&&!this.pending?'':'disabled'}>投稿する</button></div>`;
      this.action('analyze-course',()=>{const analysis=analyzeCourse(data);this.message=analysis.solvable?'クリア可能な組み合わせがあります。':analysis.error;this.renderEditor(false);});
      this.action('publish-course',()=>this.publish());
    }
    this.action('editor-undo',()=>{model.undo();this.message='';this.renderEditor();});this.action('draft-save',()=>{this.save();this.message='下書きを保存しました。';this.renderEditor(false);});this.action('test-course',()=>this.test());
    this.ports.pick(position=>this.coordinate(position),[data.min,data.max]);
    if(preview)this.ports.preview(courseStage(data),[data.min,data.max]);
  }
  private tryEdit(fn:(course:CourseData)=>void):void {try{this.change(fn);}catch(error){this.error(error);}}
  private objectText(data:CourseData,p:number):string {const labels=[data.goal===p?'ゴール':'',data.hazards.includes(p)?'トゲ':'',data.springs[p]?`${data.springs[p].kind==='add'?'+':'×'}${data.springs[p].value}のばね`:'',data.key===p?'鍵':''];for(const [a,b] of Object.entries(data.warps))if(Number(a)===p||b===p)labels.push(`ワープ ↔ ${Number(a)===p?b:a}`);return `${p}マス目：${labels.filter(Boolean).join('・')||'なし'}`;}
  coordinate(position:number):void {
    if(this.view!=='editor'||!this.editor)return;const data=this.editor.draft.data;if(!Number.isInteger(position)||position<data.min||position>data.max)return;
    this.position=position;
    if(this.tab===4){this.renderEditor(false);return;}
    try{
      if(this.moveFrom!==null){const from=this.moveFrom;this.moveFrom=null;this.change(c=>moveGimmicks(c,from,position));return;}
      if(this.tool==='select'){this.tab=2;this.renderEditor(false);return;}
      if(this.tool==='warp'){
        if(this.warpFrom===null){this.warpFrom=position;this.renderEditor(false);return;}
        const from=this.warpFrom;this.warpFrom=null;if(from===position){this.renderEditor(false);return;}
        this.change(c=>{c.warps[from]=position;});return;
      }
      this.change(c=>{if(this.tool==='goal')c.goal=position;else if(this.tool==='hazard')c.hazards=[...new Set([...c.hazards,position])];else if(this.tool==='key')c.key=position;else if(this.tool==='remove')removeGimmicks(c,position);else if(this.tool==='add'||this.tool==='multiply')c.springs[position]={kind:this.tool==='add'?'add':'multiply',value:this.value};});
    }catch(error){this.error(error);}
  }
  private async test():Promise<void>{
    if(!this.editor)return;const model=this.editor,data=structuredClone(model.draft.data),fingerprint=courseFingerprint(data),analysis=analyzeCourse(data);if(!analysis.solvable)throw Error(analysis.error);this.save();
    this.close();this.ports.play({kind:'test',stage:courseStage(data),title:data.name,
      start:async()=>null,
      finish:async(state,choices)=>{if(state.status!=='clear'||courseFingerprint(model.draft.data)!==fingerprint)return;model.certify(choices);this.drafts.save(model.draft);},
      back:()=>{this.view='editor';this.editor=model;this.tab=3;this.renderEditor();},
    });
  }
  private async publish():Promise<void>{
    if(!this.editor?.cleared)throw Error('変更後のコースをテストプレイでクリアしてください。');
    if(!this.api.user){this.save();await this.api.account();if(!this.api.user){this.message='投稿にはGoogleログインが必要です。';this.account();return;}}
    this.pending=true;this.renderEditor(false);
    try{const course=await this.api.publish(this.editor.draft.data,this.editor.draft.certificate!.choices,this.editor.draft.sourceId);this.editor.draft.sourceId=course.id;delete this.editor.draft.certificate;this.save();this.message='投稿しました。';this.detail(course,true);}finally{this.pending=false;if(this.view==='editor')this.renderEditor(false);}
  }
  openMine():void {this.view='mine';this.page=0;this.mineTab='drafts';this.message='';this.renderMine();}
  private renderMine():void {
    if(this.mineTab==='published'){void this.browse(true);return;}
    this.ports.pick(null);const all=this.drafts.list(),pages=Math.max(1,Math.ceil(all.length/this.size));this.page=Math.min(this.page,pages-1);
    this.shell('マイコース',`<div class="hub-tabs"><button id="mine-drafts" aria-pressed="true">下書き</button><button id="mine-published">投稿済み</button><button id="draft-new" class="primary">新しくつくる</button></div><div class="course-grid">${all.slice(this.page*this.size,(this.page+1)*this.size).map(d=>`<article class="course-card"><img src="${courseThumbnail(d.data)}" alt="配置"><h3>${E(d.data.name)}</h3><div class="course-card-actions"><button class="secondary" data-edit-draft="${E(d.id)}">編集</button><button class="secondary" data-copy-draft="${E(d.id)}">複製</button><button class="secondary" data-delete-draft="${E(d.id)}">削除</button></div></article>`).join('')||'<p class="hub-empty">下書きはまだありません。</p>'}</div>${this.pager(this.page,pages)}`);
    this.action('draft-new',()=>this.openEditor());this.action('mine-published',()=>{this.mineTab='published';return this.browse(true);});
    this.root.querySelectorAll<HTMLButtonElement>('[data-edit-draft]').forEach(b=>b.onclick=()=>this.openEditor(all.find(d=>d.id===b.dataset.editDraft)!));
    this.root.querySelectorAll<HTMLButtonElement>('[data-copy-draft]').forEach(b=>b.onclick=()=>{try{this.openEditor(this.drafts.duplicate(all.find(d=>d.id===b.dataset.copyDraft)!));}catch(e){this.error(e);}});
    this.root.querySelectorAll<HTMLButtonElement>('[data-delete-draft]').forEach(b=>b.onclick=()=>{if(b.dataset.confirm!=='yes'){b.dataset.confirm='yes';b.textContent='削除する';return;}try{this.drafts.remove(b.dataset.deleteDraft!);this.renderMine();}catch(e){this.error(e);}});
    this.bindPager(()=>this.renderMine());
  }
  private pager(page:number,pages:number):string {return `<div class="hub-pager"><button class="secondary" id="hub-prev" ${page?'':'disabled'}>前へ</button><span>${page+1} / ${pages}</span><button class="secondary" id="hub-next" ${page<pages-1?'':'disabled'}>次へ</button></div>`;}
  private bindPager(render:()=>void|Promise<void>):void {this.action('hub-prev',()=>{this.page--;return render();});this.action('hub-next',()=>{this.page++;return render();});}
  async browse(mine=false):Promise<void>{
    this.view=mine?'mine':'browse';this.ports.pick(null);const request=++this.loadId;
    this.shell(mine?'投稿済みコース':'みんなのコース',`<form id="course-search" class="course-search"><input id="search-text" aria-label="コース名・ID検索" placeholder="コース名・ID" maxlength="80" value="${E(this.query.search)}"><select id="course-sort" aria-label="並び替え">${[['newest','新着順'],['popular','人気順'],['players','プレイ人数順'],['clearRate','クリア率順']].map(([id,label])=>`<option value="${id}" ${id===this.query.sort?'selected':''}>${label}</option>`).join('')}</select><button class="secondary">検索</button><label><input id="unplayed-only" type="checkbox" ${this.query.unplayed?'checked':''}>未プレイ</label></form><div id="online-courses" class="course-grid"><p class="hub-empty">${this.api.configured?'読み込み中…':'公開コース機能は準備中です。コース制作と下書き保存は利用できます。'}</p></div><div id="online-pages"></div>`);
    this.el<HTMLFormElement>('course-search').onsubmit=e=>{e.preventDefault();this.query.search=this.el<HTMLInputElement>('search-text').value;this.query.sort=this.el<HTMLSelectElement>('course-sort').value as CourseSort;this.query.unplayed=this.el<HTMLInputElement>('unplayed-only').checked;this.page=0;void this.browse(mine);};
    if(!this.api.configured)return;
    if(mine&&!this.api.user){try{await this.api.account();}catch(error){this.error(error);return;}if(!this.api.user){this.error(Error('投稿済みコースの管理にはログインしてください。'));return;}}
    try{const page=await this.api.list({...this.query,page:this.page,mine,limit:this.size} as CourseQuery);if(request!==this.loadId||this.root.hidden)return;this.courses=page.courses;this.total=page.total;
      this.el('online-courses').innerHTML=this.courses.map(c=>`<article class="course-card"><img src="${courseThumbnail(c.data)}" alt="配置"><h3><button data-open-course="${c.id}">${E(c.name)}</button></h3><p>${E(c.author)}${c.published?'':'・非公開'}${c.moderated?'・管理者非公開':''}</p><p>${c.players}人 · ${c.players>=10?Math.round(c.clears/c.players*100)+'%クリア':'集計中'} · ♥ ${c.likes}</p><small>${E(new Date(c.createdAt).toLocaleDateString('ja-JP'))}</small></article>`).join('')||'<p class="hub-empty">コースが見つかりませんでした。</p>';
      this.el('online-pages').innerHTML=this.pager(this.page,Math.max(1,Math.ceil(this.total/this.size)));this.bindPager(()=>this.browse(mine));
      this.root.querySelectorAll<HTMLButtonElement>('[data-open-course]').forEach(b=>b.onclick=()=>this.detail(this.courses.find(c=>c.id===b.dataset.openCourse)!));
    }catch(error){if(request===this.loadId){const list=this.el('online-courses');if(list)list.innerHTML='<p class="hub-empty">コースを読み込めませんでした。</p>';this.error(error);}}
  }
  private detail(course:OnlineCourse,posted=false):void {
    if(posted)this.message='投稿しました。';
    this.view='detail';const mine=course.ownerId===this.api.user?.id;
    this.shell(course.name,`<div class="course-detail"><img src="${courseThumbnail(course.data)}" alt="コースの配置"><p>${E(course.description)}</p><p>制作者：${E(course.author)} · ID ${course.id} · v${course.version}</p><p>${course.players}人プレイ · ${course.players>=10?Math.round(course.clears/course.players*100)+'%クリア':'クリア率は集計中'} · ♥ ${course.likes}</p><div class="course-detail-actions"><button class="primary" id="online-play">プレイ</button><button class="secondary" id="online-like">${course.liked?'いいね済み':'いいね'}</button><button class="secondary" id="online-share">Xへ共有</button><button class="secondary" id="online-copy">URLをコピー</button><button class="secondary" id="online-report">通報</button></div>${mine?'<div class="course-owner-actions"><button class="secondary" id="online-edit">新バージョンを編集</button><button class="secondary" id="online-visibility">'+(course.published?'非公開にする':'公開する')+'</button><button class="secondary" id="online-delete">削除</button></div>':''}<div class="course-detail-actions"><button class="secondary" id="online-duplicate">複製してつくる</button><button class="secondary" id="online-back">一覧に戻る</button></div></div>`);
    this.action('online-play',()=>this.playOnline(course));this.action('online-like',async()=>{if(!this.api.user){await this.api.account();if(!this.api.user){this.message='いいねにはログインしてください。';this.account();return;}}await this.api.like(course.id,!course.liked);this.detail(await this.api.get(course.id,course.version));});
    this.action('online-share',()=>this.share(course,false));this.action('online-copy',async()=>{await navigator.clipboard.writeText(courseUrl(course.id,course.version));this.ports.notice('URLをコピーしました。');});
    this.action('online-duplicate',()=>this.openEditor(this.drafts.create({...course.data,name:(course.name+' のコピー').slice(0,40)})));
    this.action('online-edit',()=>this.openEditor(this.drafts.create(course.data,course.id)));
    this.action('online-visibility',async()=>{await this.api.manage(course.id,course.published?'unpublish':'publish');this.detail(await this.api.get(course.id));});
    this.action('online-delete',async()=>{const button=this.el('online-delete');if(button.dataset.confirm!=='yes'){button.dataset.confirm='yes';button.textContent='削除する';return;}await this.api.manage(course.id,'delete');this.page=0;await this.browse(true);});
    this.action('online-back',()=>this.browse(mine));this.action('online-report',()=>this.report(course));
  }
  private share(course:OnlineCourse,cleared:boolean):void {window.open('https://twitter.com/intent/tweet?text='+encodeURIComponent(courseShareText(course,cleared)),'_blank','noopener,noreferrer');}
  private playOnline(course:OnlineCourse):void {
    let recording:Promise<string|null>|null=null;
    this.close();this.ports.play({kind:'published',stage:courseStage(course.data),title:course.name,author:course.author,
      start:async()=>{recording=this.api.start(course).catch(error=>{this.ports.notice(error instanceof Error?error.message:'記録できませんでした。');return null;});return null;},
      finish:async(state,choices)=>{if(state.status!=='clear'||!recording)return;void recording.then(async ticket=>{if(ticket)await this.api.finish(ticket,choices);}).catch(error=>this.ports.notice(error instanceof Error?error.message:'記録できませんでした。'));},
      back:()=>{this.page=0;void this.browse();},like:async()=>{if(!this.api.user){await this.api.account();if(!this.api.user)throw Error('いいねにはログインしてください。');}await this.api.like(course.id,true);this.ports.notice('いいねしました。');},share:()=>this.share(course,true)});
  }
  private report(course:OnlineCourse):void {this.shell('コースを通報',`<div class="course-detail"><p>${E(course.name)}</p><label>理由<select id="report-reason"><option>不適切な名前・説明</option><option>不正なコース</option><option>その他</option></select></label><label>補足<textarea id="report-text" maxlength="300" rows="3"></textarea></label><button class="primary" id="report-submit">送信する</button><button class="secondary" id="report-back">戻る</button></div>`);this.action('report-submit',async()=>{await this.api.request('report',{id:course.id,reason:this.el<HTMLSelectElement>('report-reason').value,detail:this.el<HTMLTextAreaElement>('report-text').value});this.message='通報を受け付けました。';this.detail(course);});this.action('report-back',()=>this.detail(course));}
  account():void {
    this.view='account';this.ports.pick(null);const user=this.api.user;
    this.shell('アカウント',`<div class="course-account">${user?`<label>ユーザー名<input id="profile-name" maxlength="24" value="${E(user.name)}"></label><button class="primary" id="profile-save">保存</button><button class="secondary" id="account-logout">ログアウト</button>${user.isAdmin?'<button class="secondary" id="admin-reports">通報の管理</button>':''}`:'<p>投稿・いいね・投稿管理にはGoogleログインが必要です。</p><button class="primary" id="account-login">Googleでログイン</button>'}<button class="secondary" id="account-back">${this.editor?'制作に戻る':'マイコースへ'}</button></div>`);
    this.action('admin-reports',()=>this.reports(0));
    this.action('account-login',async()=>{if(this.editor){this.save();const url=new URL(location.href);url.searchParams.set('draft',this.editor.draft.id);history.replaceState(null,'',url);}await this.api.login();});
    this.action('account-logout',()=>this.api.logout());this.action('profile-save',async()=>{await this.api.profile(this.el<HTMLInputElement>('profile-name').value);this.message='ユーザー名を保存しました。';this.account();});this.action('account-back',()=>{if(this.editor){this.view='editor';this.renderEditor();}else this.openMine();});
  }
  private async reports(page:number):Promise<void>{
    const result=await this.api.request<{reports:{id:string;course_id:string;reason:string;detail:string}[]}>('reports');const size=this.size,rows=result.reports.slice(page*size,(page+1)*size);
    this.shell('通報の管理',`<div class="course-grid">${rows.map(r=>`<article class="course-card"><h3>${E(r.course_id)}</h3><p>${E(r.reason)}</p><p>${E(r.detail)}</p><button class="secondary" data-hide-course="${E(r.course_id)}">管理者非公開にする</button></article>`).join('')||'<p>通報はありません。</p>'}</div>${this.pager(page,Math.max(1,Math.ceil(result.reports.length/size)))}`);
    this.root.querySelectorAll<HTMLButtonElement>('[data-hide-course]').forEach(b=>b.onclick=()=>{void this.api.manage(b.dataset.hideCourse!,'hide').then(()=>{b.disabled=true;b.textContent='非公開にしました';}).catch(e=>this.error(e));});
    this.action('hub-prev',()=>this.reports(page-1));this.action('hub-next',()=>this.reports(page+1));
  }
  async restore():Promise<void>{const url=new URL(location.href),id=url.searchParams.get('course'),draftId=url.searchParams.get('draft');if(url.searchParams.has('code')||url.searchParams.has('account')){try{await this.api.account();url.searchParams.delete('account');url.searchParams.delete('code');history.replaceState(null,'',url);}catch(error){this.error(error);}}if(id){this.message='';try{const course=await this.api.get(id.toUpperCase(),Number(url.searchParams.get('version'))||undefined);this.detail(course);this.playOnline(course);}catch(error){await this.browse();this.error(error);}}else if(draftId){const draft=this.drafts.list().find(d=>d.id===draftId);if(draft)this.openEditor(draft);}}
}
