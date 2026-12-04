/** Wire Works CAD - App Factory */
import { createApp } from 'vue';
import App from './app.vue';
import './styles.css';

export function createWireWorksApp() {
  const app = createApp(App);
  
  app.config.globalProperties.$units = {
    mm: (v: number) => `${v.toFixed(2)} mm`,
    inches: (v: number) => `${v.toFixed(2)}"`
  };
  
  return app;
}

export { App };
export default createWireWorksApp();