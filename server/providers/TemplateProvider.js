import { MediaProvider, fillTemplate } from './MediaProvider.js';

/**
 * Sources-only provider built from URL templates in providers.config.json.
 * It never fetches anything itself: it turns a title into stream URLs.
 *
 *   {
 *     "name": "Home NAS",
 *     "type": "template",
 *     "baseUrl": "http://nas.local:8096",
 *     "subs": [{ "lang": "en", "label": "English" }],
 *     "sources": [
 *       { "name": "NAS 1080p", "quality": "1080p", "type": "dedicated", "player": "video",
 *         "movieUrl":   "{baseUrl}/movies/{id}.mp4",
 *         "episodeUrl": "{baseUrl}/shows/{id}/{season}/{episode}.mp4" }
 *     ]
 *   }
 *
 * Placeholders filled here: {baseUrl} {id} {type} {year} {season} {episode}
 * and any external id as {ids.<key>}. {quality} and {cc} are left for the
 * player, which fills them from the viewer's settings.
 */
export class TemplateProvider extends MediaProvider {
  static defaultCapabilities = ['sources'];

  async getTitles() {
    return [];
  }

  async getTitleDetails() {
    return null;
  }

  async getStreamSources(id, { title, season, episode } = {}) {
    const isEpisode = Boolean(season && episode);
    const vars = {
      baseUrl: this.config.baseUrl || '',
      id,
      type: title?.type,
      year: title?.year,
      season,
      episode,
      ids: title?.ids || {},
    };
    const defaultSubs = Array.isArray(this.config.subs) ? this.config.subs : [];
    const out = [];
    for (const s of this.config.sources || []) {
      const template = isEpisode ? s.episodeUrl || s.url : s.movieUrl || s.url;
      if (!template) continue;
      const url = fillTemplate(template, vars);
      // Skip sources whose template needs a value this title does not have,
      // e.g. {ids.imdb} for a title without an IMDb id.
      const unresolved = (url.match(/\{([\w.]+)\}/g) || []).filter((p) => p !== '{quality}' && p !== '{cc}');
      if (unresolved.length) continue;
      out.push({ ...s, url, subs: s.subs || defaultSubs });
    }
    return out;
  }
}
