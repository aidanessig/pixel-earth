// Initialize the map with world bounds restriction
const map = L.map('map', {
    minZoom: 3,
    maxBounds: [[-90, -180], [90, 180]], 
    maxBoundsViscosity: 1.0 
}).setView([40.7589, -73.9851], 13);

// Retro color palette - adjusted to reduce gray
const RETRO_PALETTE = [
    [45, 120, 210],    // water blue
    [100, 180, 60],    // grass green
    [30, 60, 20],      // dark green (forest)
    [210, 180, 120],   // tan/sand (farmland)
    [90, 75, 60],      // brown (road)
    [230, 220, 190],   // light beige/cream (other/general terrain)
    [255, 255, 255],   // white
    [160, 160, 160],   // medium gray (urban areas only)
    [80, 80, 80],      // dark gray (roads)
    [220, 120, 60],    // orange/red
];

const PIXEL_SIZE = 4; // Permanent pixel size

// Convert RGB to HSL
function rgbToHsl(r, g, b) {
    r /= 255;
    g /= 255;
    b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    let h, s, l = (max + min) / 2;

    if (max === min) {
        h = s = 0;
    } else {
        const d = max - min;
        s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
        switch (max) {
            case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
            case g: h = ((b - r) / d + 2) / 6; break;
            case b: h = ((r - g) / d + 4) / 6; break;
        }
        h *= 360;
    }
    return [Math.round(h), Math.round(s * 100), Math.round(l * 100)];
}

// Improved terrain classification
function classifyTerrain(r, g, b) {
    const [h, s, l] = rgbToHsl(r, g, b);
    
    // Water detection
    if (isWaterColor(r, g, b)) {
        return RETRO_PALETTE[0]; // water blue
    }
    
    // Very bright pure white (snow only)
    if (l > 95 && s < 5) {
        return RETRO_PALETTE[6]; // white (only for snow)
    }
    
    // Greenish vegetation (hue 65-145)
    if (h >= 65 && h <= 145) {
        // Very dark green = dense forest
        if (l < 45) {
            return RETRO_PALETTE[2]; // dark green
        }
        // Medium green = grass/parks
        if (l < 78) {
            return RETRO_PALETTE[1]; // grass green
        }
        // Light greenish = still grass
        if (l < 85) {
            return RETRO_PALETTE[1]; // grass green
        }
        // Very light greenish = light beige
        return RETRO_PALETTE[5]; // light beige
    }
    
    // Tan/farmland - strict criteria
    if (h >= 50 && h <= 65 && s > 30 && l > 65 && l < 82) {
        return RETRO_PALETTE[3]; // tan/sand
    }
    
    // Brownish tones (roads, dirt paths)
    if (h >= 20 && h <= 50 && s > 15 && l < 55) {
        return RETRO_PALETTE[4]; // brown
    }
    
    // Urban/buildings - ONLY very low saturation AND mid-lightness
    if (s < 8 && l > 55 && l < 75) {
        return RETRO_PALETTE[7]; // medium gray (true urban only)
    }
    
    // Very dark gray areas (roads, shadows)
    if (s < 10 && l < 40) {
        return RETRO_PALETTE[8]; // dark gray
    }
    
    // Light colored "other" areas - use light beige instead of gray
    if (l > 75) {
        return RETRO_PALETTE[5]; // light beige
    }
    
    // Medium lightness "other" areas
    if (l > 50 && l <= 75) {
        return RETRO_PALETTE[5]; // light beige
    }
    
    // Default: find closest color
    return findClosestColorRaw(r, g, b);
}

// Check if a color is water
function isWaterColor(r, g, b) {
    const waterR = 159;
    const waterG = 178;
    const waterB = 202;
    
    const tolerance = 15;
    
    const isWater = Math.abs(r - waterR) <= tolerance &&
                    Math.abs(g - waterG) <= tolerance &&
                    Math.abs(b - waterB) <= tolerance;
    
    const isBluishGray = b > g && g > r && b > 160 && r > 140 && r < 175;
    
    return isWater || isBluishGray;
}

// Find closest color in palette
function findClosestColorRaw(r, g, b) {
    let minDist = Infinity;
    let closest = RETRO_PALETTE[0];
    
    for (const color of RETRO_PALETTE) {
        const dist = Math.sqrt(
            Math.pow(r - color[0], 2) +
            Math.pow(g - color[1], 2) +
            Math.pow(b - color[2], 2)
        );
        if (dist < minDist) {
            minDist = dist;
            closest = color;
        }
    }
    return closest;
}

// Custom tile layer that pixelates tiles and composites multiple layers
L.TileLayer.PixelatedComposite = L.TileLayer.extend({
    createTile: function(coords, done) {
        const tile = document.createElement('canvas');
        const tileSize = this.getTileSize();
        tile.width = tileSize.x;
        tile.height = tileSize.y;

        // Load terrain background
        const terrainImg = new Image();
        terrainImg.crossOrigin = 'anonymous';
        
        // Load toner lines (roads)
        const linesImg = new Image();
        linesImg.crossOrigin = 'anonymous';
        
        let terrainLoaded = false;
        let linesLoaded = false;
        
        const checkBothLoaded = () => {
            if (terrainLoaded && linesLoaded) {
                const ctx = tile.getContext('2d');
                
                // First draw terrain
                ctx.drawImage(terrainImg, 0, 0, tileSize.x, tileSize.y);
                
                // Then overlay roads/lines
                ctx.drawImage(linesImg, 0, 0, tileSize.x, tileSize.y);
                
                // Apply pixelation to the composite
                this.pixelateTile(ctx, tileSize.x, tileSize.y);
                
                done(null, tile);
            }
        };
        
        terrainImg.onload = () => {
            terrainLoaded = true;
            checkBothLoaded();
        };
        
        linesImg.onload = () => {
            linesLoaded = true;
            checkBothLoaded();
        };
        
        terrainImg.onerror = () => {
            done(new Error('Terrain tile load failed'), tile);
        };
        
        linesImg.onerror = () => {
            // If lines fail, just continue with terrain only
            linesLoaded = true;
            checkBothLoaded();
        };

        // Set the URLs
        terrainImg.src = `https://tiles.stadiamaps.com/tiles/stamen_terrain_background/${coords.z}/${coords.x}/${coords.y}.png`;
        linesImg.src = `https://tiles.stadiamaps.com/tiles/stamen_toner_lines/${coords.z}/${coords.x}/${coords.y}.png`;
        
        return tile;
    },

    pixelateTile: function(ctx, width, height) {
        const imageData = ctx.getImageData(0, 0, width, height);
        const data = imageData.data;

        for (let y = 0; y < height; y += PIXEL_SIZE) {
            for (let x = 0; x < width; x += PIXEL_SIZE) {
                let r = 0, g = 0, b = 0, count = 0;
                let waterPixels = 0;
                let blackPixels = 0; // Count black pixels (roads from toner-lines)
                
                // Average the color of the pixel block
                for (let dy = 0; dy < PIXEL_SIZE && y + dy < height; dy++) {
                    for (let dx = 0; dx < PIXEL_SIZE && x + dx < width; dx++) {
                        const idx = ((y + dy) * width + (x + dx)) * 4;
                        const pr = data[idx];
                        const pg = data[idx + 1];
                        const pb = data[idx + 2];
                        
                        r += pr;
                        g += pg;
                        b += pb;
                        count++;
                        
                        if (isWaterColor(pr, pg, pb)) {
                            waterPixels++;
                        }
                        
                        // Check for roads (black or very dark from toner-lines)
                        if (pr < 50 && pg < 50 && pb < 50) {
                            blackPixels++;
                        }
                    }
                }
                
                r = Math.floor(r / count);
                g = Math.floor(g / count);
                b = Math.floor(b / count);

                let nr, ng, nb;
                
                // Priority 1: If significant black pixels (roads), make it dark gray
                if (blackPixels > count * 0.2) {
                    [nr, ng, nb] = RETRO_PALETTE[8]; // dark gray for roads
                }
                // Priority 2: Water
                else if (waterPixels > 0) {
                    [nr, ng, nb] = RETRO_PALETTE[0]; // water blue
                }
                // Priority 3: Classify terrain
                else {
                    [nr, ng, nb] = classifyTerrain(r, g, b);
                }

                // Fill the entire block with the color
                for (let dy = 0; dy < PIXEL_SIZE && y + dy < height; dy++) {
                    for (let dx = 0; dx < PIXEL_SIZE && x + dx < width; dx++) {
                        const idx = ((y + dy) * width + (x + dx)) * 4;
                        data[idx] = nr;
                        data[idx + 1] = ng;
                        data[idx + 2] = nb;
                    }
                }
            }
        }
        
        ctx.putImageData(imageData, 0, 0);
    }
});

// Initialize with composite layer (terrain background + toner lines)
let currentLayer = new L.TileLayer.PixelatedComposite(
    '', // URL not used since we load both in createTile
    {
        attribution: '&copy; <a href="https://stadiamaps.com/">Stadia Maps</a>, &copy; <a href="https://stamen.com/">Stamen Design</a>, &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a>',
        maxZoom: 18
    }
).addTo(map);

// ==================== UI FUNCTIONALITY ====================

// Menu toggle
const menuBtn = document.getElementById('menu-btn');
const menuPanel = document.getElementById('menu-panel');
const menuOverlay = document.getElementById('menu-overlay');

menuBtn.addEventListener('click', () => {
    menuBtn.classList.toggle('active');
    menuPanel.classList.toggle('open');
    menuOverlay.classList.toggle('show');
});

menuOverlay.addEventListener('click', () => {
    menuBtn.classList.remove('active');
    menuPanel.classList.remove('open');
    menuOverlay.classList.remove('show');
});

// Reset view button
document.getElementById('reset-view').addEventListener('click', () => {
    map.setView([40.7589, -73.9851], 13);
    menuBtn.classList.remove('active');
    menuPanel.classList.remove('open');
    menuOverlay.classList.remove('show');
});

// Search functionality
const searchInput = document.getElementById('search-input');
const searchBtn = document.getElementById('search-btn');
const searchResults = document.getElementById('search-results');

let searchTimeout;

searchInput.addEventListener('input', (e) => {
    clearTimeout(searchTimeout);
    const query = e.target.value.trim();
    
    if (query.length < 3) {
        searchResults.classList.remove('show');
        return;
    }
    
    searchTimeout = setTimeout(() => {
        searchLocation(query);
    }, 300);
});

searchBtn.addEventListener('click', () => {
    const query = searchInput.value.trim();
    if (query.length >= 3) {
        searchLocation(query);
    }
});

searchInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
        const query = searchInput.value.trim();
        if (query.length >= 3) {
            searchLocation(query);
        }
    }
});

async function searchLocation(query) {
    try {
        // Using Nominatim (OpenStreetMap) geocoding service
        const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`);
        const data = await response.json();
        
        if (data.length > 0) {
            displaySearchResults(data);
        } else {
            searchResults.innerHTML = '<div class="search-result-item">No results found</div>';
            searchResults.classList.add('show');
        }
    } catch (error) {
        console.error('Search error:', error);
        searchResults.innerHTML = '<div class="search-result-item">Search error. Please try again.</div>';
        searchResults.classList.add('show');
    }
}

function displaySearchResults(results) {
    searchResults.innerHTML = '';
    
    results.forEach(result => {
        const item = document.createElement('div');
        item.className = 'search-result-item';
        
        const name = document.createElement('div');
        name.className = 'search-result-name';
        name.textContent = result.display_name.split(',')[0];
        
        const detail = document.createElement('div');
        detail.className = 'search-result-detail';
        detail.textContent = result.display_name;
        
        item.appendChild(name);
        item.appendChild(detail);
        
        item.addEventListener('click', () => {
            map.setView([result.lat, result.lon], 14);
            searchResults.classList.remove('show');
            searchInput.value = '';
        });
        
        searchResults.appendChild(item);
    });
    
    searchResults.classList.add('show');
}

// Hide search results when clicking outside
document.addEventListener('click', (e) => {
    if (!searchInput.contains(e.target) && !searchResults.contains(e.target) && !searchBtn.contains(e.target)) {
        searchResults.classList.remove('show');
    }
});

console.log('🌍 Pixel Earth loaded!');