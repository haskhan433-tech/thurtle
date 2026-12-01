/**
 * THURTLE — UnitedIQ Maintenance Mode Toggle Controller
 * Usage:
 *   node scripts/toggle-maintenance.js on       (Enables maintenance page & deploys)
 *   node scripts/toggle-maintenance.js off      (Restores live inventory app & deploys)
 *   node scripts/toggle-maintenance.js status   (Checks current hosting mode)
 *   Add --no-deploy to skip auto-deploying to Firebase
 */

const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const configPath = path.resolve(__dirname, '../firebase.json');
const fbConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));

const arg = (process.argv[2] || '').toLowerCase();
const shouldDeploy = !process.argv.includes('--no-deploy');

if (!['on', 'off', 'status'].includes(arg)) {
  console.log('❌ Invalid command.');
  console.log('Usage:');
  console.log('  node scripts/toggle-maintenance.js on [--no-deploy]');
  console.log('  node scripts/toggle-maintenance.js off [--no-deploy]');
  console.log('  node scripts/toggle-maintenance.js status');
  process.exit(1);
}

const currentDest = fbConfig.hosting?.rewrites?.[0]?.destination || '/index.html';
const currentMode = currentDest.includes('maintenance') ? 'MAINTENANCE (ON)' : 'LIVE APP (OFF)';

if (arg === 'status') {
  console.log('═══════════════════════════════════════════════════');
  console.log(' Current Hosting Mode:', currentMode);
  console.log(' Rewrite Destination:', currentDest);
  console.log('═══════════════════════════════════════════════════');
  process.exit(0);
}

const newDest = arg === 'on' ? '/maintenance.html' : '/index.html';
if (!fbConfig.hosting.rewrites) fbConfig.hosting.rewrites = [{ source: '**', destination: newDest }];
else fbConfig.hosting.rewrites[0].destination = newDest;

// Ensure maintenance.html is deployed when maintenance mode is ON
const ignoreList = Array.isArray(fbConfig.hosting.ignore) ? fbConfig.hosting.ignore : [];
if (arg === 'on') {
  fbConfig.hosting.ignore = ignoreList.filter(item => item !== 'maintenance.html');
} else if (!ignoreList.includes('maintenance.html')) {
  fbConfig.hosting.ignore = [...ignoreList, 'maintenance.html'];
}

fs.writeFileSync(configPath, JSON.stringify(fbConfig, null, 2) + '\n', 'utf8');

console.log('═══════════════════════════════════════════════════');
console.log(`✅ Maintenance mode set to: ${arg.toUpperCase()} (${newDest})`);
console.log('═══════════════════════════════════════════════════');

if (shouldDeploy) {
  console.log('🚀 Deploying hosting rewrite to Firebase...');
  try {
    execSync('npx --yes firebase-tools deploy --only hosting --non-interactive', {
      cwd: path.resolve(__dirname, '..'),
      stdio: 'inherit'
    });
    console.log('🎉 DEPLOYMENT COMPLETE!');
    console.log(arg === 'on'
      ? '🔒 The site is now in MAINTENANCE MODE. Visitors will see the Under Development page.'
      : '🟢 The site is now LIVE. Visitors can use the full Inventory Management System.'
    );
  } catch (err) {
    console.error('❌ Deploy error:', err.message || err);
    process.exit(1);
  }
} else {
  console.log('ℹ️ --no-deploy specified. Config updated locally.');
}
