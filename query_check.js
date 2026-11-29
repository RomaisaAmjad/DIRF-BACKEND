require('dotenv').config({path:'C:/Users/Administrator/Desktop/DIRF/DIRF-BACKEND/.env'});
const {Sequelize}=require('sequelize');
const sequelize=new Sequelize(process.env.DATABASE_URL,{dialect:'postgres',dialectOptions:{ssl:{require:true,rejectUnauthorized:false}},logging:false});
(async()=>{try{await sequelize.authenticate();
  const [idRows]=await sequelize.query(`SELECT id FROM "IdentitySubjects" WHERE id='777685de-0e53-4af4-877c-5c755def7c39' LIMIT 1;`);
  console.log('IdentitySubjects found:', idRows.length);
  const [consRows]=await sequelize.query(`SELECT "subjectId" FROM "ConsentRecords" WHERE "subjectId"='777685de-0e53-4af4-877c-5c755def7c39' LIMIT 1;`);
  console.log('ConsentRecords found:', consRows.length);
}catch(e){console.error('Error', e.message);}finally{await sequelize.close();}})();
