/**
 * Stream Detector Module
 * 
 * Uses Playwright to navigate to a page and detect HLS (.m3u8) streams
 * by monitoring network traffic.
 */

const { chromium } = require('playwright');

// Timeout for stream detection (10 seconds)
const DETECTION_TIMEOUT = 10000;

/**
 * Detects HLS (.m3u8) streams from a given URL
 * 
 * @param {string} url - The URL to navigate to
 * @returns {Promise<Object>} Result object with found flag and streams array
 */
async function detectStreams(url) {
  let browser = null;
  let context = null;
  let page = null;

  // Array to store detected streams
  const detectedStreams = [];
  
  // Set to track unique stream URLs (avoid duplicates)
  const seenUrls = new Set();

  try {
    // Launch Chromium browser with realistic settings
    browser = await chromium.launch({
      headless: true, // Run in headless mode
    });

    // Create a new browser context with realistic user agent
    context = await browser.newContext({
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
      // Disable images and fonts for faster loading (optional optimization)
      // We'll keep them enabled to mimic normal browser behavior more closely
    });

    // Create a new page
    page = await context.newPage();

    // Set up network request/response listeners BEFORE navigation
    // This ensures we catch all network traffic from the start
    page.on('request', (request) => {
      const requestUrl = request.url();
      
      // Check if the request URL ends with .m3u8
      if (requestUrl.includes('.m3u8')) {
        // Only process if we haven't seen this URL before
        if (!seenUrls.has(requestUrl)) {
          seenUrls.add(requestUrl);
          
          // Extract headers needed for accessing the stream
          const headers = request.headers();
          
          detectedStreams.push({
            url: requestUrl,
            headers: {
              'referer': headers['referer'] || url,
              'origin': headers['origin'] || new URL(url).origin,
              'user-agent': headers['user-agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            }
          });
        }
      }
    });

    page.on('response', async (response) => {
      const responseUrl = response.url();
      
      // Check if the response URL ends with .m3u8
      if (responseUrl.includes('.m3u8')) {
        // Only process if we haven't seen this URL before
        if (!seenUrls.has(responseUrl)) {
          seenUrls.add(responseUrl);
          
          // Get request object from response to extract headers
          const request = response.request();
          const headers = request.headers();
          
          detectedStreams.push({
            url: responseUrl,
            headers: {
              'referer': headers['referer'] || url,
              'origin': headers['origin'] || new URL(url).origin,
              'user-agent': headers['user-agent'] || 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
            }
          });
        }
      }
    });

    // Navigate to the target URL
    // Use waitUntil: 'networkidle' to wait for network activity to settle
    // This helps catch streams that load after initial page load
    const navigationPromise = page.goto(url, {
      waitUntil: 'networkidle',
      timeout: 30000 // 30 second timeout for navigation
    });

    // Wait for either navigation to complete OR timeout for stream detection
    const timeoutPromise = new Promise((resolve) => {
      setTimeout(() => {
        resolve('timeout');
      }, DETECTION_TIMEOUT);
    });

    // Race between navigation and timeout
    await Promise.race([navigationPromise, timeoutPromise]);

    // Wait a bit more for any late-loading streams
    // Some streams might load after the page is fully loaded
    await new Promise(resolve => setTimeout(resolve, 2000));

    // Clean up browser resources
    if (page) {
      await page.close().catch(err => console.error('Error closing page:', err));
    }
    if (context) {
      await context.close().catch(err => console.error('Error closing context:', err));
    }
    if (browser) {
      await browser.close().catch(err => console.error('Error closing browser:', err));
    }

    // Return the result
    if (detectedStreams.length > 0) {
      return {
        found: true,
        streams: detectedStreams,
        detectedAt: new Date().toISOString()
      };
    } else {
      return {
        found: false,
        streams: [],
        message: 'No HLS streams detected within the timeout period',
        detectedAt: new Date().toISOString()
      };
    }

  } catch (error) {
    // Ensure cleanup even if there's an error
    try {
      if (page) await page.close();
      if (context) await context.close();
      if (browser) await browser.close();
    } catch (cleanupError) {
      console.error('Error during cleanup:', cleanupError);
    }

    // Re-throw the error with context
    throw new Error(`Stream detection failed: ${error.message}`);
  }
}

module.exports = {
  detectStreams
};
