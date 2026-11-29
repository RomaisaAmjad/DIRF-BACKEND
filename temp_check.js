require('dotenv').config({path:'C:/Users/Administrator/Desktop/DIRF/DIRF-BACKEND/.env'});
const {Sequelize}=require('sequelize');
const sequelize=new Sequelize(process.env.DATABASE_URL,{dialect:'postgres',dialectOptions:{ssl:{require:true,rejectUnauthorized:false}}});
(async()=>{
  try{
    await sequelize.authenticate();
    console.log('DB connection successful');
    const [rows]=await sequelize.query("SELECT id FROM "IdentitySubjects" WHERE id='777685de-0e53-4af4-877c-5c755def7c39' LIMIT 1;");
    if(rows.length>0){
      console.log('Subject ID exists');
    }else{
      console.log('Subject ID NOT found');
    }
    const [consRows]=await sequelize.query("SELECT * FROM "ConsentRecords" WHERE "subjectId"='777685de-0e53-4af4-877c-5c755def7c39' LIMIT 1;");
    console.log('Consent records count:',consRows.length);
    await sequelize.close();
  }catch(e){
    console.error('Error:', e.message);
  }
})();
