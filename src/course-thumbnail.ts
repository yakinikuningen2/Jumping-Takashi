import type {CourseData} from './course-schema';
export function courseThumbnail(course:CourseData):string {
  const width=320,min=Math.min(0,course.min),max=Math.max(course.goal,course.max),x=(n:number)=>20+(n-min)/(max-min)*(width-40);
  const hazards=course.hazards.map(p=>`<path d="M${x(p)-4} 88l4-9 4 9z" fill="#c4785e"/>`).join('');
  const springs=Object.keys(course.springs).map(p=>`<path d="M${x(+p)-3} 86l6-3-6-3 6-3" fill="none" stroke="#b58b30" stroke-width="2"/>`).join('');
  const portals=Object.entries(course.warps).map(([a,b])=>`<path d="M${x(+a)} 89Q${(x(+a)+x(b))/2} 120 ${x(b)} 89" fill="none" stroke="#a290c4" stroke-dasharray="3 3"/><circle cx="${x(+a)}" cy="87" r="4" fill="#a290c4"/><circle cx="${x(b)}" cy="87" r="4" fill="#a290c4"/>`).join('');
  const key=course.key===null?'':`<circle cx="${x(course.key)}" cy="69" r="4" fill="none" stroke="#c8a84a" stroke-width="2"/><path d="M${x(course.key)} 73v10" stroke="#c8a84a" stroke-width="2"/>`;
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="320" height="130" viewBox="0 0 320 130"><rect width="320" height="130" rx="12" fill="#e7f4ef"/><path d="M20 89h280" stroke="#c1d9cb" stroke-dasharray="2 4"/><rect x="${x(0)-7}" y="89" width="14" height="9" rx="2" fill="#75b79e"/><rect x="${x(course.goal)-7}" y="89" width="14" height="9" rx="2" fill="#a8cc79"/><path d="M${x(course.goal)} 88V53l15 5-15 5" fill="#a8cc79" stroke="#426654" stroke-width="2"/>${hazards}${springs}${portals}${key}</svg>`;
  return 'data:image/svg+xml,'+encodeURIComponent(svg);
}
