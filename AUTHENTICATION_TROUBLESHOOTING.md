# NetSuite Authentication Troubleshooting Guide

## Current Issue Summary

**Status**: ❌ Authentication failing with `token_rejected` error  
**Error**: `Invalid login attempt. For more details, see the Login Audit Trail in the NetSuite UI at Setup > Users/Roles > User Management > View Login Audit Trail.`  
**Root Cause**: Token-Based Authentication (TBA) token is being rejected by NetSuite

## Diagnostic Information

### OAuth Configuration Status
✅ OAuth 1.0a signature generation is correct  
✅ Account ID format is valid: `3630411`  
✅ Consumer Key format is valid (64 char hex)  
✅ Consumer Secret format is valid (64 char hex)  
✅ Token ID format is valid (64 char hex)  
✅ Token Secret format is valid (64 char hex)  
✅ HMAC-SHA256 signature method is correct  
✅ Realm parameter correctly set  

### Issues Fixed
✅ **Duplicate realm parameter**: Fixed issue where realm was being added twice to Authorization header  
✅ **TypeScript compilation errors**: All compilation issues resolved  

### Current Issue
❌ **TBA Token Rejected**: NetSuite is rejecting the token credentials with `error="token_rejected"`

## Required Actions

The authentication issue is **not** with the OAuth signature generation - it's working correctly. The issue is with the **Token-Based Authentication (TBA) credentials** themselves.

### 1. Check NetSuite Login Audit Trail
**Location**: Setup > Users/Roles > User Management > View Login Audit Trail  
**Look for**: Recent failed login attempts from the token user  
**Check**: What specific error is shown for the failed attempts  

### 2. Verify TBA Token Status
**Check if the token is**:
- ✅ Still active (not expired or revoked)
- ✅ Associated with the correct user
- ✅ Associated with a user that has the necessary permissions
- ✅ Associated with a role that has SuiteQL access

### 3. Verify Integration Application
**Location**: Setup > Integration > Manage Integrations  
**Find**: The integration associated with the Consumer Key  
**Check**:
- Integration is enabled
- TBA is enabled for the integration
- Token-based authentication is allowed
- Consumer Key/Secret match exactly

### 4. Verify User Permissions
**Location**: Setup > Users/Roles > Manage Roles  
**Find**: The role assigned to the token user  
**Required Permissions**:
- SuiteQL/SuiteAnalytics access
- REST Web Services permission
- Access to customer records (for the test queries)
- Login permission

### 5. Check Token Expiration
**Location**: Setup > Users/Roles > Access Tokens  
**Find**: The specific token ID being used  
**Check**:
- Token is not expired
- Token is not revoked
- Token shows "Active" status

## Test Commands

### Verify OAuth Implementation
```bash
# Test OAuth signature generation (should show no duplicate realm)
node oauth-debug.js

# Test full authentication flow
node test-auth.js
```

### Expected Success Response
When authentication is working, you should see:
```
✅ SuiteQL Connection successful!
📊 Connection result: true
```

## Next Steps

**For NetSuite Administrator**:
1. Check the Login Audit Trail for specific error details
2. Verify the TBA token is active and associated with a user with SuiteQL permissions
3. Ensure the integration application has TBA enabled
4. Consider creating a new token if the current one is compromised

**For Developer**:
1. The OAuth implementation is correct - no code changes needed for signature generation
2. Focus on credential verification rather than authentication logic
3. Consider adding more detailed error logging for TBA-specific issues

## Technical Details

### OAuth Signature Verification
The OAuth 1.0a signature generation has been verified to be correct:
- Uses HMAC-SHA256 as required by NetSuite
- Includes proper realm parameter (account ID)
- Generates valid oauth_timestamp and oauth_nonce
- Creates correct signature for the request

### Error Analysis
- **HTTP Status**: 401 Unauthorized
- **OAuth Error**: `token_rejected`  
- **WWW-Authenticate Header**: `OAuth realm="3630411", error="token_rejected", error_description="Invalid login attempt."`
- **NetSuite Error Code**: `INVALID_LOGIN`

This specific error pattern indicates the OAuth signature is valid but the **token credentials are invalid or expired**.

## Resolution Priority

🔴 **HIGH PRIORITY**: Check NetSuite TBA token status and user permissions  
🟡 **MEDIUM PRIORITY**: Verify integration application configuration  
🟢 **LOW PRIORITY**: OAuth implementation (already verified correct)  