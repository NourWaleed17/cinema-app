/**
 * Cinema App Configuration
 * Based on streaming website discovery and testing requirements
 */

module.exports = {
  // Testing parameters
  test: {
    // Website accessibility checks
    checkWebsiteAccess: true,

    // Video playback checks
    checkVideoPlayback: true,

    // HLS streaming checks
    checkHLSStreaming: true,

    // CDN domain identification
    identifyCDNDomains: true,

    // Filtering category checks
    checkFilteringCategories: true,

    // SSL inspection effects
    checkSSLInspection: true
  },

  // Test resources (legitimate sources)
  testResources: {
    // BBC R&D -- Big Buck Bunny
    bigBuckBunny: 'https://bbcrd.com/bigbuckbunny',

    // GitHub -- public-test-streams
    publicTestStreams: 'https://github.com/public-test-streams'
  },

  // Network filtering settings
  network: {
    // Company policy for streaming sites
    allowedDomains: [
      // Add domains that should be allowed by company policy
    ],

    blockedDomains: [
      // Add domains that should be blocked by company policy
    ]
  },

  // Output configuration
  output: {
    // Log file location
    logFile: './logs/test-results.log',

    // Results format
    resultsFormat: 'json', // or 'csv'

    // Include detailed reports
    detailedReports: true
  }
};