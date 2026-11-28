import 'dart:io';
import 'dart:convert';

void main() async {
  print('🔍 Testing API calls...');
  
  try {
    final client = HttpClient();
    final request = await client.getUrl(
      Uri.parse('https://api-be-music.thaonv.site/api/v1/tracks?limit=10&page=1')
    );
    
    final response = await request.close();
    final responseBody = await response.transform(utf8.decoder).join();
    
    print('📡 Response Status: ${response.statusCode}');
    print('📄 Response Headers: ${response.headers}');
    print('📄 Response Body: ${responseBody.substring(0, responseBody.length > 500 ? 500 : responseBody.length)}...');
    
    if (response.statusCode == 200) {
      final jsonData = jsonDecode(responseBody) as Map<String, dynamic>;
      print('✅ JSON parsed successfully');
      print('📊 Total tracks: ${jsonData['total']}');
      print('📊 Items count: ${jsonData['items']?.length ?? 0}');
      
      if (jsonData['items'] != null) {
        final items = jsonData['items'] as List<dynamic>;
        for (int i = 0; i < items.length && i < 3; i++) {
          final item = items[i] as Map<String, dynamic>;
          print('🎵 Track ${i + 1}: ${item['title']} by ${item['artists']?.map((a) => a['name']).join(', ') ?? 'Unknown'}');
        }
      }
    } else {
      print('❌ API call failed with status: ${response.statusCode}');
    }
    
    client.close();
  } catch (e) {
    print('❌ Error: $e');
  }
}
