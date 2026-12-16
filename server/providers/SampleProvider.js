import { MediaProvider, fillTemplate } from './MediaProvider.js';
import { buildCatalog } from './sampleCatalog.js';

/**
 * EXAMPLE provider. Returns mock data in exactly the shape a real provider
 * returns (see ./schema.js), and points its stream sources at the small
 * sample video bundled in public/sample-media. Replace it by disabling it in
 * providers.config.json and enabling an "http" or "template" provider.
 */
export class SampleProvider extends MediaProvider {
  static defaultCapabilities = ['catalog', 'sources'];

  constructor(config) {
    super(config);
    this.titles = buildCatalog(new Date());
    this.byId = new Map(this.titles.map((t) => [t.id, t]));
    this.latencyMs = Number(config.options?.latencyMs ?? 0);
  }

  async delay() {
    if (this.latencyMs > 0) await new Promise((r) => setTimeout(r, this.latencyMs));
  }

  async getTitles() {
    await this.delay();
    // List responses leave out the heavy season/episode data, like most APIs.
    return this.titles.map(({ seasons, ...summary }) => summary); // eslint-disable-line no-unused-vars
  }

  async getTitleDetails(id) {
    await this.delay();
    return this.byId.get(String(id)) ?? null;
  }

  async getStreamSources(id, { season, episode } = {}) {
    await this.delay();
    if (!this.byId.has(String(id))) return [];
    const ep = season && episode ? `S${season}E${episode}` : '';
    const subs = [
      { lang: 'en', label: 'English', url: '/sample-media/sample.en.vtt' },
      { lang: 'es', label: 'Español', url: '/sample-media/sample.es.vtt' },
    ];
    const vars = { id, ep };
    return [
      {
        name: 'Sample Direct',
        quality: '1080p',
        type: 'dedicated',
        player: 'video',
        // {quality} is filled in by the player; the sample file ignores it.
        url: fillTemplate('/sample-media/sample.webm?title={id}&ep={ep}&quality={quality}', vars).replace('&ep={ep}', ''),
        qualities: ['1080p', '720p', '480p'],
        subs,
        cors: true,
      },
      {
        name: 'Sample MP4',
        quality: '720p',
        type: 'dedicated',
        player: 'video',
        url: fillTemplate('/sample-media/sample.mp4?title={id}&ep={ep}', vars).replace('&ep={ep}', ''),
        subs,
        cors: true,
      },
      {
        name: 'Sample Embed',
        quality: '720p',
        type: 'external',
        player: 'iframe',
        // An embedded page. {cc} becomes the chosen subtitle language.
        url: fillTemplate('/sample-embed.html?title={id}&ep={ep}&cc={cc}', vars).replace('&ep={ep}', ''),
        subs: subs.map(({ lang, label }) => ({ lang, label })),
      },
      {
        name: 'Sample Offline',
        quality: '4K',
        type: 'external',
        player: 'video',
        // Deliberately missing file: shows the automatic server fallback.
        url: '/sample-media/does-not-exist.webm',
      },
    ];
  }
}
