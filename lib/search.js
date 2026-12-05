const stopWords = new Set('a an the to of for and is it my please can you with what that this how me help we our on in at do does be need want using'.split(' '));

function terms(text) {
  const words = String(text || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().match(/[\p{L}\p{N}]+/gu) || [];
  return words.filter(word => !stopWords.has(word)).map(word => {
    if (word.length > 4 && word.endsWith('ies')) return word.slice(0, -3) + 'y';
    if (word.length > 3 && word.endsWith('s') && !/(ss|us|is)$/.test(word)) return word.slice(0, -1);
    return word;
  });
}

export const brief = value => String(value || '').replace(/\s+/g, ' ').trim().slice(0, 350);

// Local BM25 ranking. Exact names win, even when the name is a stop word.
export function search(skills, query, limit = 8) {
  const exact = query.trim().toLowerCase();
  const keywords = [...new Set(terms(query))];
  const documents = skills.map(skill => ({
    skill,
    words: terms([skill.name, skill.name, skill.description, skill.whenToUse, skill.provider].join(' ')),
  }));
  const average = documents.reduce((count, doc) => count + doc.words.length, 0) / documents.length || 1;
  const weights = new Map(keywords.map(word => {
    const frequency = documents.filter(doc => doc.words.includes(word)).length;
    return [word, Math.log(1 + (documents.length - frequency + 0.5) / (frequency + 0.5))];
  }));
  return documents.map(({skill, words}) => {
    let score = 0;
    for (const [word, weight] of weights) {
      const count = words.filter(token => token === word).length;
      if (count) score += weight * count * 2.2 / (count + 1.2 * (0.25 + 0.75 * words.length / average));
    }
    return {skill, score, exact: skill.name === exact};
  }).filter(hit => hit.exact || hit.score > 0)
    .sort((a, b) => Number(b.exact) - Number(a.exact) || b.score - a.score || a.skill.name.localeCompare(b.skill.name))
    .slice(0, limit).map(hit => hit.skill);
}
