// The dark board at the top of a page: the one thing worth knowing there, with its number in lamps. Same look as the home.
import {homeIcon} from './home-icons.js?v=web-edea863d9d3c87dd';
/** Every argument is markup: escape what a member can write. */
export const pageBoard=({icon,label,aside='',title,value='',tone='amber',note='',extra=''})=>`<section class="page-board"><div class="board-top"><b>${label}</b>${aside?`<span>${aside}</span>`:''}</div><div class="page-board-main"><div><h2>${title}</h2>${value?`<strong class="led ${tone}">${value}</strong>`:''}${note?`<p>${note}</p>`:''}</div>${homeIcon(icon)}</div>${extra}</section>`;
export const lampBar=(percent,label)=>`<div class="fund-bar" role="progressbar" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><i style="width:${percent}%"></i></div>`;
