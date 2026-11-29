require('dotenv').config({path:'C:/Users/Administrator/Desktop/DIRF/DIRF-BACKEND/.env'});
const {Sequelize}=require('sequelize');
const sequelize=new Sequelize(process.env.DATABASE_URL,{dialect:'postgres',dialectOptions:{ssl:{require:true,rejectUnauthorized:false}},logging:false});
sequelize.authenticate()
  .then(()=>{ console.log('SUCCESS'); process.exit(0); })
  .catch(err=>{ console.error('FAIL', err.message); process.exit(1); });
