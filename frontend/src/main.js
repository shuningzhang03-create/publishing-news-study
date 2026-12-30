import { createApp } from 'vue';
import { createRouter,createWebHistory } from 'vue-router';
import App from './App.vue';
import Home from './Home.vue';
import Learn from './Learn.vue';
import Reports from './Reports.vue';
import './styles.css';
const router=createRouter({history:createWebHistory(),routes:[{path:'/',component:Home},{path:'/learn/:id',component:Learn},{path:'/reports',component:Reports}],scrollBehavior:()=>({top:0})});
createApp(App).use(router).mount('#app');
