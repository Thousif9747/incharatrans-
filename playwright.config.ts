
import {defineConfig} from '@playwright/test'
const useDist=process.env.AQUATRACK_TEST_DIST==='true'
export default defineConfig({
 timeout:120000,
 expect:{timeout:20000},
 testDir:'./tests/e2e',
 use:{baseURL:'http://127.0.0.1:45782',channel:'chrome'},
 webServer:{command:useDist?'npm run preview -- --host 127.0.0.1 --port 45782 --strictPort':'npm run dev -- --host 127.0.0.1 --port 45782 --strictPort',url:'http://127.0.0.1:45782',reuseExistingServer:!useDist}
})
