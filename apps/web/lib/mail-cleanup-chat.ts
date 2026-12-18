const NARRATIVE=/\b(says|said|wrote|claims?|stated|hypothetical(?:ly)?)\b/i;
const toDays=(n:number,unit:string)=>unit.startsWith('day')?n:unit.startsWith('week')?n*7:unit.startsWith('month')?n*30:n*365;
const daysFrom=(n:string,unit:string)=>{const days=toDays(Number(n),unit.toLowerCase());return days>=1&&days<=36500?days:null;};

/** A wide variety of everyday phrasing, still anchored so narrative/quoted mail text never matches.
 *  "permanent"/"forever" framing is blocked here: this path only ever moves mail to recoverable Trash. */
function strictCleanup(value:string) {
  if(/\b(permanent(?:ly)?|forever)\b/i.test(value))return null;
  const preview=/^(?:please\s+)?(?:delete|trash|remove|clean\s*(?:up|out)?|clear\s*out|empty\s*out?|preview|find|show)(?:\s+(?:all|every))?(?:\s+of)?(?:\s+(?:my|our))?(?:\s+old)?\s+(?:e-?mails?|messages|mail)\b(?:\s+that\s+are)?(?:\s+(?:not in (?:a|any|a custom|any custom) folder|without (?:a |any )?(?:custom )?(?:folder|labels?)))?(?:\s+that\s+(?:are|is))?\s+(?:older than|over|more than|past)\s+(\d{1,5})\s*(days?|weeks?|months?|years?)(?:\s+old)?(?:[,.]?\s*(?:and\s+)?(?:exclude|excluding)\s+starred(?:\s+(?:emails|messages))?)?[.!]?$/i.exec(value);
  if(!preview)return null;
  const days=daysFrom(preview[1],preview[2]);
  if(days==null)return null;
  return {action:'preview_cleanup' as const,days,exclude_starred:/exclud(?:e|ing) starred/i.test(value)};
}
/** Catches a recognizable command even when a word is glued or garbled (e.g. a dictation/typo artifact),
 *  by not requiring the mail noun to stand on its own. Still requires an explicit age, and still blocks
 *  permanent/forever framing, so a bare "delete all my mail" or quoted/narrative text is never actioned. */
function looseCleanup(value:string) {
  if(/\b(permanent(?:ly)?|forever)\b/i.test(value))return null;
  if(!/\b(?:delete|trash|remove|clean|clear|empty|wipe)\b/i.test(value))return null;
  if(!/mail/i.test(value))return null;
  const age=/(?:older than|over|more than|past)\s+(\d{1,5})\s*(days?|weeks?|months?|years?)/i.exec(value);
  if(!age)return null;
  const days=daysFrom(age[1],age[2]);
  if(days==null)return null;
  return {action:'preview_cleanup' as const,days,exclude_starred:/exclud(?:e|ing) starred/i.test(value)};
}
/** Emptying Trash is irreversible by design, so this never shares a verb with the recoverable cleanup
 *  above (it always names "trash" explicitly) and is never blocked for saying "permanently" — that is
 *  exactly what it does. Still requires an explicit age; still blocks narrative/quoted text. */
function strictEmptyTrash(value:string) {
  const preview=/^(?:please\s+)?(?:empty|permanently\s+delete|clear\s*out|clear|wipe(?:\s+out)?)(?:\s+out)?(?:\s+(?:all|every))?(?:\s+of)?(?:\s+(?:my|our))?\s+trash(?:\s+folder)?(?:\s+that\s+(?:is|are))?\s+(?:older than|over|more than|past)\s+(\d{1,5})\s*(days?|weeks?|months?|years?)(?:\s+old)?[.!]?$/i.exec(value);
  if(!preview)return null;
  const days=daysFrom(preview[1],preview[2]);
  if(days==null)return null;
  return {action:'preview_empty_trash' as const,days};
}
function looseEmptyTrash(value:string) {
  if(!/\btrash\b/i.test(value))return null;
  if(!/\b(?:empty|wipe|clear|permanently\s+delete)\b/i.test(value))return null;
  const age=/(?:older than|over|more than|past)\s+(\d{1,5})\s*(days?|weeks?|months?|years?)/i.exec(value);
  if(!age)return null;
  const days=daysFrom(age[1],age[2]);
  if(days==null)return null;
  return {action:'preview_empty_trash' as const,days};
}
/** Only the latest explicit user message may request an action. */
export function cleanupIntent(text:string) {
  const value=text.trim();
  if(value.length>300||/[\r\n]/.test(value))return null;
  const confirmCleanup=/^confirm cleanup ([a-f0-9]{32})[.!]?$/i.exec(value);
  if(confirmCleanup)return {action:'confirm_cleanup' as const,ticket:confirmCleanup[1].toLowerCase()};
  const confirmEmpty=/^confirm empty trash ([a-f0-9]{32})[.!]?$/i.exec(value);
  if(confirmEmpty)return {action:'confirm_empty_trash' as const,ticket:confirmEmpty[1].toLowerCase()};
  if(NARRATIVE.test(value))return null;
  return strictEmptyTrash(value)??looseEmptyTrash(value)??strictCleanup(value)??looseCleanup(value);
}
const safeCell=(value:unknown)=>String(value??'').replace(/[\r\n|<>\[\]`*_\\]/g,' ').slice(0,160);
export function cleanupSummary(data:Record<string,any>) {
  if(data.kind==='cleanup_result')return `Cleanup finished: ${data.moved.length} moved to Trash, ${data.skipped.length} skipped because they no longer qualified, ${data.uncertain.length} uncertain, ${(data.not_attempted??[]).length} not attempted because the time limit was reached.\n\n${data.scope}`;
  if(data.kind==='empty_trash_result')return `Empty Trash finished: ${data.deleted.length} permanently deleted, ${data.skipped.length} skipped because they no longer qualified, ${data.uncertain.length} uncertain, ${(data.not_attempted??[]).length} not attempted because the time limit was reached.\n\n${data.scope}`;
  if(data.kind==='empty_trash_preview'){
    const rows=data.items.map((e:{from:string;subject:string;date:string})=>`| ${safeCell(e.from)} | ${safeCell(e.subject)} | ${safeCell(e.date)} |`).join('\n');
    return `**Empty Trash preview: ${data.count} email(s)** already in Trash, received before ${data.before}. This permanently deletes them — not recoverable.\n\n${data.scope}\n\n${data.more?'More matches exist. This confirmation covers only the emails below. Request another preview after completing this batch.\n\n':''}${rows?'| From | Subject | Received |\n|---|---|---|\n'+rows+'\n\n':''}${data.ticket?`To permanently delete exactly this selection, send:\n\nConfirm empty trash ${data.ticket}\n\nThis single-use preview expires at ${data.expires_at}. Eligibility (still in Trash, still this old) is checked again before each delete.`:'No matching emails were found.'}`;
  }
  if(data.kind!=='cleanup_preview')throw new Error('Missing cleanup receipt.');
  const rows=data.items.map((e:{from:string;subject:string;date:string})=>`| ${safeCell(e.from)} | ${safeCell(e.subject)} | ${safeCell(e.date)} |`).join('\n');
  return `Cleanup preview: **${data.count} emails** received before ${data.before}.\n\n${data.scope}\n\n${data.more?'More matches exist. This confirmation covers only the emails below. Request another preview after completing this batch.\n\n':''}${rows?'| From | Subject | Received |\n|---|---|---|\n'+rows+'\n\n':''}${data.ticket?`To move exactly this selection to Trash, send:\n\nConfirm cleanup ${data.ticket}\n\nThis single-use preview expires at ${data.expires_at}. Eligibility is checked again before moving each email.`:'No matching emails were found.'}`;
}
