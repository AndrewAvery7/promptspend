/**
 * The columns OpenAI's "Export CSV > Activity data" writes, as of December 2026.
 * Every id and figure below is made up.
 */
export const OPENAI_ACTIVITY = `start_time,end_time,start_time_iso,end_time_iso,project_id,num_model_requests,user_id,api_key_id,model,batch,service_tier,input_tokens,output_tokens,input_cached_tokens,input_cache_write_tokens,input_cache_write_30m_tokens,input_cache_write_12h_tokens,input_uncached_tokens,input_text_tokens,output_text_tokens,input_cached_text_tokens,input_audio_tokens,input_cached_audio_tokens,output_audio_tokens,input_image_tokens,input_cached_image_tokens,output_image_tokens,api_source
1796083200,1796169600,2026-12-01T00:00:00Z,2026-12-02T00:00:00Z,proj_example,10,user_example,key_example,gpt-6.2-sol,False,default,9000000,1000000,2000000,1000000,750000,250000,6000000,9000000,1000000,2000000,0,0,0,0,0,0,responses
1796169600,1796256000,2026-12-02T00:00:00Z,2026-12-03T00:00:00Z,proj_example,10,user_example,key_example,gpt-6-luna-2026-09-01,False,incentivized-tier,4000000,1500000,0,0,0,0,4000000,4000000,1500000,0,0,0,0,0,0,0,responses
1796169600,1796256000,2026-12-02T00:00:00Z,2026-12-03T00:00:00Z,proj_example,10,user_example,key_example,gpt-6-luna-2026-09-01,False,default,1000000,500000,0,0,0,0,1000000,1000000,500000,0,0,0,0,0,0,0,responses
1796256000,1796342400,2026-12-03T00:00:00Z,2026-12-04T00:00:00Z,proj_example,10,user_example,key_example,gpt-6.2-sol,True,default,1000000,200000,0,0,0,0,1000000,1000000,200000,0,0,0,0,0,0,0,responses`;
