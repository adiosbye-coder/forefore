import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // Windows: 탐색기·백신이 이미지를 잠그면(EBUSY) 감시자가 죽어 서버가 종료됨 → 정적 에셋은 감시 제외
    watch: { ignored: ['**/public/assets/**'] },
  },
});
