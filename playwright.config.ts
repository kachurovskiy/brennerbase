import { defineConfig } from '@playwright/test';
import { resolve } from 'node:path';
if(!process.env.CI)process.env.PLAYWRIGHT_BROWSERS_PATH ||= resolve('.cache/browsers');
export default defineConfig({
  testDir:'tests',fullyParallel:false,workers:1,timeout:45000,
  use:{baseURL:'http://127.0.0.1:4173/brennerbase/',viewport:{width:1440,height:960},
    launchOptions:{args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']},screenshot:'only-on-failure'},
  webServer:process.env.ATLAS_EXTERNAL_SERVER?undefined:{command:'node scripts/serve-site.mjs',url:'http://127.0.0.1:4173/brennerbase/',reuseExistingServer:!process.env.CI},
});
