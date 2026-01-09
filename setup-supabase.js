require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

async function setupSupabase() {
  console.log('🚀 Setting up Supabase for SMAGOK Admissions...');
  
  const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SERVICE_KEY
  );

  try {
    // Test connection
    const { data: testData, error: testError } = await supabase
      .from('settings')
      .select('*')
      .limit(1);

    if (testError && testError.code === '42P01') {
      console.log('⚠️ Tables not created yet. Please run the SQL in Supabase SQL Editor.');
      console.log('📋 Go to: https://app.supabase.com/project/[YOUR_PROJECT]/sql');
      console.log('📋 Copy the SQL schema from schema.sql file');
    } else {
      console.log('✅ Supabase connection successful!');
      console.log('✅ Tables already exist.');
      
      // Count records
      const { count: admissionsCount } = await supabase
        .from('admissions')
        .select('*', { count: 'exact', head: true });
      
      const { count: paymentsCount } = await supabase
        .from('payments')
        .select('*', { count: 'exact', head: true });

      console.log(`📊 Admissions: ${admissionsCount || 0}`);
      console.log(`💰 Payments: ${paymentsCount || 0}`);
    }

    // Check if settings exist
    const { data: settings } = await supabase
      .from('settings')
      .select('*');

    if (!settings || settings.length === 0) {
      console.log('⚙️ Inserting default settings...');
      
      const defaultSettings = [
        { setting_key: 'admission_fee', setting_value: '150000', description: 'Default admission fee in UGX' },
        { setting_key: 'school_name', setting_value: 'St. Maria Goretti S.S.S Katende', description: 'School name' },
        { setting_key: 'contact_phone', setting_value: '+256702478536', description: 'Contact phone number' },
        { setting_key: 'contact_email', setting_value: 'stmariagorettisss@gmail.com', description: 'Contact email' },
        { setting_key: 'motto', setting_value: 'Faith & Diligence', description: 'School motto' }
      ];

      for (const setting of defaultSettings) {
        const { error } = await supabase
          .from('settings')
          .upsert(setting, { onConflict: 'setting_key' });

        if (error) {
          console.error(`❌ Error inserting ${setting.setting_key}:`, error.message);
        } else {
          console.log(`✅ Added: ${setting.setting_key}`);
        }
      }
    }

    console.log('\n🎉 Setup complete!');
    console.log('\n📋 Next steps:');
    console.log('1. Start server: npm start');
    console.log('2. Test API: curl http://localhost:3000/health');
    console.log('3. Configure ZengaPay webhook in dashboard');
    console.log('4. Update React Native app with new API URL');

  } catch (error) {
    console.error('❌ Setup failed:', error);
  }
}

setupSupabase();